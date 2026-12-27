import assert from "node:assert/strict";
import test from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { dashboardDateKey } from "../../lib/dashboard-kpi";
import { firmarLectura } from "../../lib/pos-corte";
import { camposBitacora, guardarRegistro, type ProgresoRegistro } from "../../lib/guardar-bitacora";
import { ACCION_FEEDBACK, opinionAbierta } from "../../lib/feedback-equipo";
import { anioDelWrapped, type Wrapped } from "../../lib/wrapped";
import { retailMonthBoundsFor } from "../../lib/report-deadlines";
import { PrismaClient, nuevoClientePrisma } from "../../lib/prisma-client";
import { assertSafeDatabaseRecords, assertSafeTestEnvironment } from "../helpers";

/**
 * Aislamiento entre tiendas **por la API de verdad**.
 *
 * ⚠️ **Por qué existe, teniendo ya `aislamiento.test.ts`.** Aquel comprueba
 * consultas de Prisma con el filtro escrito DENTRO de la propia prueba: demuestra
 * que Postgres sabe filtrar, que no estaba en duda. Una ruta que se olvidara del
 * `storeId` seguiría pasando la CI entera, que es justo el fallo que se quiere
 * impedir.
 *
 * Aquí se levanta la aplicación real, se inicia sesión con el PIN de la gerencia
 * de una tienda y se piden datos por HTTP. El filtro que se prueba es el que
 * escribe la ruta, no el de la prueba.
 *
 * ⚠️ **Las dos direcciones se comprueban.** Una aserción de «no aparece nadie de
 * la otra tienda» la cumple también una respuesta vacía o un servidor roto. Antes
 * se confirma contra la base que los datos ajenos EXISTEN, y después que los
 * propios SÍ vienen en la respuesta. Sin esas dos, la prueba pasa sin probar.
 *
 * ⚠️ **Solo corre donde el seed ya dejó las dos tiendas sintéticas**, que hoy es
 * el Postgres efímero del trabajo `integracion`. Y se comprueba MIRANDO la base,
 * no por una variable: en una máquina de desarrollo con `.env.test` configurado,
 * `TEST_DATABASE_URL` existe igual, así que ese candado no sujetaba nada — esta
 * suite llegó a levantar un servidor de verdad contra una base local. Si faltan
 * las tiendas, se salta sin arrancar nada; que el seed no haya corrido lo dice
 * `aislamiento.test.ts`, que sí lo afirma.
 */

let saltar = !process.env.TEST_DATABASE_URL;
let motivoSalto = "sin TEST_DATABASE_URL";

const NORTE = "TEST-STORE-001";
const SUR = "TEST-STORE-002";
const PUERTO = "3102";
const RAIZ = `http://127.0.0.1:${PUERTO}`;
// Credencial ficticia del backend de captura. Una sesión de asesor no la sustituye.
const CAPTURE_SECRET = "solo-ci-captura-sintetica-no-es-un-secreto-real";

/** Todo lo que identifica a la tienda vecina dentro de una respuesta JSON. */
const HUELLAS_AJENAS = [SUR, "test-manager-2", "test-advisor-3", "TEST-GER-002", "TEST-ADV-003"];

let prisma: PrismaClient;
let servidor: ChildProcess | null = null;
let registroServidor = "";
let descriptorRegistro: number | null = null;

/**
 * Apaga el servidor de pruebas.
 *
 * ⚠️ **`next dev` NO es el servidor: lo BIFURCA.** Matar al hijo deja vivo al
 * nieto (`next-server`), que heredó las tuberías de salida; mientras esas
 * tuberías sigan abiertas, el bucle de eventos del proceso de pruebas no se
 * vacía y el ejecutor no termina nunca. En Windows no se nota --la prueba salía
 * en doce segundos-- pero en Linux costó **19 minutos colgada** hasta agotar el
 * tiempo del trabajo, con las cinco pruebas ya en verde.
 *
 * Dos medidas, y cada una basta por su cuenta:
 *
 *   - La salida va a un FICHERO, no a tuberías. El proceso de pruebas no
 *     sostiene ningún descriptor del servidor, sobreviva quien sobreviva.
 *   - En POSIX el hijo se lanza como líder de su grupo (`detached`) y se mata
 *     el GRUPO entero con el pid en negativo, así que el nieto se va con él.
 */
function apagarServidor(): void {
  if (servidor) {
    try {
      if (process.platform !== "win32" && servidor.pid) process.kill(-servidor.pid, "SIGKILL");
      else servidor.kill("SIGKILL");
    } catch {
      // Ya no estaba.
    }
    servidor.unref();
    servidor = null;
  }
  if (descriptorRegistro !== null) {
    try {
      fs.closeSync(descriptorRegistro);
    } catch {
      // Ya cerrado.
    }
    descriptorRegistro = null;
  }
}

/** Lo último del registro del servidor. Sin tuberías, esta es la única pista. */
function colaDelRegistro(lineas = 25): string {
  try {
    return fs.readFileSync(registroServidor, "utf8").split(/\r?\n/).slice(-lineas).join("\n");
  } catch {
    return "(sin registro del servidor)";
  }
}

async function esperarAlServidor(intentos = 120): Promise<boolean> {
  for (let intento = 0; intento < intentos; intento += 1) {
    try {
      const respuesta = await fetch(`${RAIZ}/api/health`);
      await respuesta.text();
      // Cualquier respuesta sirve: lo que se espera es que ATIENDA, no que la
      // base esté sana. `next dev` compila bajo demanda y tarda en el primer hit.
      return true;
    } catch {
      // Todavía no levanta.
    }
    await new Promise((listo) => setTimeout(listo, 1000));
  }
  return false;
}

function galleta(cabeceras: Headers): string | null {
  const puesta = cabeceras.get("set-cookie");
  if (!puesta) return null;
  const casa = puesta.match(/clarvex\.session=([^;]+)/);
  return casa ? `clarvex.session=${casa[1]}` : null;
}

// Una sesión de navegador por empleado. Las pruebas específicas de login
// hacen sus propias solicitudes y comprueban la respuesta directamente.
const sesiones = new Map<string, string>();
async function entrar(numeroEmpleado: string): Promise<string> {
  const anterior = sesiones.get(numeroEmpleado);
  if (anterior) return anterior;
  const respuesta = await fetch(`${RAIZ}/api/auth/employee-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "login", employeeNumber: numeroEmpleado, pin: "1234" })
  });
  const cuerpo = await respuesta.text();
  assert.equal(respuesta.status, 200, `login de ${numeroEmpleado}: ${respuesta.status} ${cuerpo}`);
  const cookie = galleta(respuesta.headers);
  assert.ok(cookie, `el login de ${numeroEmpleado} no devolvió sesión`);
  sesiones.set(numeroEmpleado, cookie);
  return cookie;
}

test.before(async () => {
  if (saltar) return;
  assertSafeTestEnvironment();
  prisma = nuevoClientePrisma(process.env.TEST_DATABASE_URL);

  // El candado de verdad: sin las tiendas del seed no hay nada que aislar, y
  // levantar un servidor contra una base ajena no es una prueba, es un riesgo.
  const sembradas = await prisma.store
    .findMany({ where: { id: { in: [NORTE, SUR] } }, select: { id: true } })
    .catch(() => []);
  if (sembradas.length < 2) {
    saltar = true;
    motivoSalto = "la base no tiene las dos tiendas sintéticas del seed";
    await prisma.$disconnect();
    return;
  }
  await assertSafeDatabaseRecords(prisma);
  // Fixtures exclusivas de la base efímera; las escrituras bajo prueba irán por HTTP.
  // El admin técnico no ocupa un segundo bloque GERENTE en la plantilla RDV.
  await prisma.user.update({ where: { id: "test-admin-1" }, data: { checklistOnly: true } });
  for (const [storeId, userId, suffix] of [[NORTE, "test-advisor-1", "norte"], [SUR, "test-advisor-3", "sur"]]) {
    await prisma.user.update({ where: { id: userId }, data: {
      name: suffix === "norte" ? "NorteSintetico Uno" : "SurSintetico Tres"
    } });
    await prisma.inventoryRound.create({ data: {
      id: `TEST-ROUND-${suffix}`, storeId, name: `RONDA-TEST-${suffix}`,
      startDate: new Date("2026-08-01T00:00:00Z"), basePieces: 100
    } });
    for (let i = 0; i < 14; i++) {
      await prisma.schedule.create({ data: {
        storeId, userId, date: new Date(Date.UTC(2026, 7, 2 + i)), status: "WORKING",
        day: ["DOMINGO", "LUNES", "MARTES", "MIERCOLES", "JUEVES", "VIERNES", "SABADO"][i % 7],
        weekStart: new Date(Date.UTC(2026, 7, i < 7 ? 2 : 9))
      } });
    }
  }

  /*
   * ⚠️ `next dev` FUERZA `NODE_ENV=development`, así que al hijo se le retira
   * `ALLOW_INTEGRATION_TEST_DATABASE` y se le entrega `DATABASE_URL` explícita:
   * el guardia de `lib/prisma.ts` exige que esas dos vayan juntas y, con el par
   * descompensado, abortaba cada petición con un 500. Es seguro porque para
   * llegar aquí ya pasó `assertSafeTestEnvironment()`.
   *
   * Y se lanza el binario local con el propio Node, no con `npx`: es idéntico en
   * las tres plataformas y `kill()` mata al servidor y no a un intérprete que lo
   * deja huérfano ocupando el puerto.
   */
  const binarioNext = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  registroServidor = path.join(os.tmpdir(), `clarvex-aislamiento-${process.pid}.log`);
  descriptorRegistro = fs.openSync(registroServidor, "w");
  servidor = spawn(process.execPath, [binarioNext, "dev", "-H", "127.0.0.1", "-p", PUERTO], {
    // Ver `apagarServidor`: sin tuberías y como líder de grupo en POSIX.
    detached: process.platform !== "win32",
    stdio: ["ignore", descriptorRegistro, descriptorRegistro],
    env: {
      ...process.env,
      NODE_ENV: "development",
      MOCK_EXTERNAL_SERVICES: "true",
      ALLOW_INTEGRATION_TEST_DATABASE: undefined,
      PORT: PUERTO,
      ADMIN_CAPTURE_SECRET: CAPTURE_SECRET,
      WRAPPED_ABIERTO: "1",
      WRAPPED_COMISIONES: "TEST-ADV-001",
      NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.join(process.cwd(), "tests/google-fonts-fixture.cjs"),
      DATABASE_URL: process.env.TEST_DATABASE_URL
    }
  });

  if (!(await esperarAlServidor())) {
    const cola = colaDelRegistro();
    apagarServidor();
    assert.fail(`el servidor de pruebas no levantó a tiempo. Últimas líneas:\n${cola}`);
  }
});

test.after(async () => {
  apagarServidor();
  if (!saltar && prisma) await prisma.$disconnect();
  // El registro se imprime siempre: es barato y es lo único que queda del
  // servidor cuando una prueba falla en el runner.
  if (registroServidor) console.log(`[servidor de pruebas] últimas líneas:\n${colaDelRegistro(15)}`);
});

test("⚠️ la tienda vecina EXISTE en la base (si no, lo de abajo no prueba nada)", async (t) => {
  if (saltar) return t.skip(motivoSalto);

  const vecinos = await prisma.user.count({ where: { storeId: SUR } });
  assert.ok(vecinos > 0, "el seed tiene que dejar gente en la tienda vecina");
});

test("⚠️ /api/app-data no devuelve NADA de la tienda vecina", async (t) => {
  if (saltar) return t.skip(motivoSalto);

  const cookie = await entrar("TEST-GER-001");
  const respuesta = await fetch(`${RAIZ}/api/app-data`, { headers: { Cookie: cookie } });
  const crudo = await respuesta.text();
  assert.equal(respuesta.status, 200, crudo.slice(0, 400));

  /*
   * Lo propio SÍ viene: sin esto, una respuesta vacía pasaría la prueba.
   *
   * ⚠️ Se comprueba con los identificadores de las PERSONAS, no con el de la
   * tienda: `app-data` no serializa `storeId` --lo sabe por la sesión-- así que
   * exigirlo hacía fallar la prueba por su propia aserción y no por un fallo de
   * aislamiento. El id de tienda se queda abajo, entre las huellas ajenas, donde
   * solo puede sobrar.
   */
  assert.ok(crudo.includes("test-manager-1"), "la gerencia de su propia tienda tiene que venir");
  assert.ok(crudo.includes("test-advisor-1"), "sus asesores tienen que venir");

  // Y lo ajeno no aparece por ningún lado de la carga útil.
  for (const huella of HUELLAS_AJENAS) {
    assert.ok(!crudo.includes(huella), `la respuesta trae "${huella}", que es de la tienda vecina`);
  }
});

test("⚠️ pedir a alguien de OTRA tienda por su id no lo encuentra", async (t) => {
  if (saltar) return t.skip(motivoSalto);

  // Es la forma del fallo real: el identificador viaja en la petición y la
  // tienda sale de la sesión. La gerencia del norte pide a un asesor del sur.
  const cookie = await entrar("TEST-GER-001");
  const respuesta = await fetch(`${RAIZ}/api/ai/coach-advisor`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ userId: "test-advisor-3" })
  });
  const cuerpo = await respuesta.text();
  assert.equal(respuesta.status, 404, cuerpo.slice(0, 400));
  assert.ok(!cuerpo.includes("Asesor Test Sur"), "no puede filtrarse ni el nombre");
});

test("⚠️ tampoco se le puede ASIGNAR trabajo a alguien de otra tienda", async (t) => {
  if (saltar) return t.skip(motivoSalto);

  // La lectura no es el único lado: una escritura que acepte un `ownerId` ajeno
  // deja una fila de una tienda apuntando a una persona de otra.
  const cookie = await entrar("TEST-GER-001");
  const respuesta = await fetch(`${RAIZ}/api/pendings`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      title: "Pendiente de prueba de aislamiento",
      description: "No debe crearse: el responsable es de otra tienda.",
      category: "OPERACION",
      priority: "MEDIA",
      ownerId: "test-advisor-3",
      dueDate: "2030-01-01"
    })
  });
  const cuerpo = await respuesta.text();
  assert.equal(respuesta.status, 400, cuerpo.slice(0, 400));

  // Y se comprueba en la base, no solo por el código: la fila no existe.
  const creado = await prisma.pending.findFirst({ where: { ownerId: "test-advisor-3" } });
  assert.equal(creado, null, "se creó un pendiente para alguien de la tienda vecina");
});

test("cada tienda ve la SUYA: la gerencia del sur recibe sus propios datos", async (t) => {
  if (saltar) return t.skip(motivoSalto);

  // El aislamiento no puede ser «no devolver nada». La otra dirección tiene que
  // funcionar igual de bien, o lo que se estaría probando es una API rota.
  const cookie = await entrar("TEST-GER-002");
  const respuesta = await fetch(`${RAIZ}/api/app-data`, { headers: { Cookie: cookie } });
  const crudo = await respuesta.text();
  assert.equal(respuesta.status, 200, crudo.slice(0, 400));

  assert.ok(crudo.includes("test-manager-2"), "la gerencia del sur tiene que verse a sí misma");
  assert.ok(crudo.includes("test-advisor-3"), "su asesor tiene que venir");
  for (const huella of [NORTE, "test-manager-1", "test-advisor-1", "TEST-GER-001"]) {
    assert.ok(!crudo.includes(huella), `la respuesta del sur trae "${huella}", que es del norte`);
  }
});

async function captura(ruta: string, body?: unknown) {
  return fetch(`${RAIZ}/api/admin/capture/${ruta}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${CAPTURE_SECRET}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

test("KPIs por HTTP: una captura no escribe al asesor de la otra tienda y conserva centavos", async (t) => {
  if (saltar) return t.skip(motivoSalto);
  for (const [storeId, employeeNumber, importe] of [[NORTE, "TEST-ADV-001", 111.25], [SUR, "TEST-ADV-003", 222.50]] as const) {
    const response = await captura("kpis", { storeId, entries: [{ employeeNumber, date: "2026-08-03", dailySales: importe, dailyGoal: 300, transactions: 1, pieces: 1 }] });
    assert.equal(response.status, 200, await response.text());
  }
  const response = await captura("kpis", { storeId: NORTE, entries: [{
    employeeNumber: "TEST-ADV-003", date: "2026-08-03", dailySales: 999, transactions: 1, pieces: 1
  }] });
  assert.equal(response.status, 200);
  const result = await response.json() as { recordsCreated: number; recordsUpdated: number; employeesNotFound: string[] };
  assert.equal(result.recordsCreated + result.recordsUpdated, 0);
  assert.ok(result.employeesNotFound.includes("TEST-ADV-003"));
  const rows = await prisma.kpi.findMany({ where: { date: new Date("2026-08-03T00:00:00Z") } });
  assert.equal(rows.find(row => row.userId === "test-advisor-1")?.dailySales.toString(), "111.25");
  assert.equal(rows.find(row => row.userId === "test-advisor-3")?.dailySales.toString(), "222.5");
});

test("Cuota Justa por HTTP guarda y lee únicamente la tienda solicitada por el backend autorizado", async (t) => {
  if (saltar) return t.skip(motivoSalto);
  const request = {
    storeId: NORTE, reportWeekStart: "2026-08-02", quotaWeekStart: "2026-08-02", scope: "quota",
    actor: "test-ci", upliftPercent: 0, whatsappBudget: 0
  };
  // La captura anterior ya fijó una meta de 300 el lunes 3. No omitirla.
  const partial = await captura("weekly-performance", { ...request, minimums: { "2026-08-02": 100.25 } });
  assert.equal(partial.status, 409);
  const response = await captura("weekly-performance", {
    ...request, minimums: { "2026-08-02": 100.25, "2026-08-03": 300 }
  });
  assert.equal(response.status, 200, await response.text());
  const own = await prisma.kpi.findFirst({ where: { userId: "test-advisor-1", date: new Date("2026-08-02T00:00:00Z") } });
  assert.equal(own?.dailyGoal.toString(), "100.25");
  const stale = await captura("weekly-performance", {
    storeId: NORTE, reportWeekStart: "2026-08-02", quotaWeekStart: "2026-08-09", scope: "quota",
    actor: "test-ci", minimums: { "2026-08-09": 200 }
  });
  assert.equal(stale.status, 409);
  assert.equal((await prisma.kpi.findUniqueOrThrow({ where: { id: own!.id } })).dailyGoal.toString(), "100.25");
  assert.equal(await prisma.weeklyPerformanceClose.count({ where: { storeId: SUR } }), 0);
  assert.equal(await prisma.kpi.count({ where: { storeId: SUR, date: new Date("2026-08-02T00:00:00Z") } }), 0);
  for (const [storeId, propio, ajeno] of [[NORTE, "test-advisor-1", "test-advisor-3"], [SUR, "test-advisor-3", "test-advisor-1"]]) {
    const read = await captura(`weekly-performance?storeId=${storeId}&weekStart=2026-08-02`);
    const text = await read.text();
    assert.equal(read.status, 200, text);
    assert.ok(text.includes(propio));
    assert.ok(!text.includes(ajeno));
  }
});

test("Kardex por HTTP: movimientos y ronda ajena quedan aislados", async (t) => {
  if (saltar) return t.skip(motivoSalto);
  for (const [storeId, marker] of [[NORTE, "MOVIMIENTO-NORTE"], [SUR, "MOVIMIENTO-SUR"]]) {
    const response = await captura("inventory", { storeId, entries: [{
      date: "2026-08-03", type: "RECEPCION", quantity: 7, reference: marker, note: marker
    }] });
    assert.equal(response.status, 200, await response.text());
  }
  const response = await captura(`inventory?storeId=${NORTE}`);
  const text = await response.text();
  assert.equal(response.status, 200, text);
  assert.ok(text.includes("MOVIMIENTO-NORTE"));
  assert.ok(!text.includes("MOVIMIENTO-SUR"));
  const ajena = await captura(`inventory?storeId=${NORTE}&roundId=TEST-ROUND-sur`);
  assert.equal(ajena.status, 200);
  assert.equal((await ajena.json() as { round: unknown }).round, null);
  const moves = await prisma.inventoryMovement.findMany();
  assert.ok(moves.some(m => m.storeId === NORTE && m.roundId === "TEST-ROUND-norte"));
  assert.ok(moves.some(m => m.storeId === SUR && m.roundId === "TEST-ROUND-sur"));
});

async function contenidoXlsx(response: Response) {
  assert.equal(response.status, 200);
  const zip = await JSZip.loadAsync(await response.arrayBuffer());
  return (await Promise.all(Object.values(zip.files).filter(f => !f.dir && f.name.endsWith(".xml")).map(f => f.async("string")))).join("\n");
}

test("exportaciones HTTP: XLSX real con datos propios y sin datos de la tienda vecina", async (t) => {
  if (saltar) return t.skip(motivoSalto);
  for (const [storeId, propio, ajeno] of [[NORTE, "NorteSintetico", "SurSintetico"], [SUR, "SurSintetico", "NorteSintetico"]]) {
    for (const ruta of [`kpis/export?storeId=${storeId}&date=2026-08-03`, `weekly-performance/export?storeId=${storeId}&weekStart=2026-08-02`]) {
      const xml = await contenidoXlsx(await captura(ruta));
      assert.ok(xml.toLowerCase().includes(propio.toLowerCase()), `Faltan datos propios en ${ruta}`);
      assert.ok(!xml.toLowerCase().includes(ajeno.toLowerCase()), `Datos ajenos en ${ruta}`);
    }
  }
  const xml = await contenidoXlsx(await captura(`inventory/export?storeId=${NORTE}`));
  assert.ok(xml.includes("MOVIMIENTO-NORTE"));
  assert.ok(!xml.includes("MOVIMIENTO-SUR"));
  const ajeno = await captura(`inventory/export?storeId=${NORTE}&roundId=TEST-ROUND-sur`);
  assert.equal(ajeno.status, 404);
});

test("roles: una sesión de asesor o gerente no sustituye la autorización del backend de captura", async (t) => {
  if (saltar) return t.skip(motivoSalto);
  for (const numero of ["TEST-ADV-001", "TEST-GER-001"]) {
    const cookie = await entrar(numero);
    for (const ruta of ["kpis", "weekly-performance", "inventory"]) {
      const response = await fetch(`${RAIZ}/api/admin/capture/${ruta}`, {
        method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: SUR })
      });
      assert.equal(response.status, 401, ruta);
    }
    for (const ruta of ["kpis/export", "weekly-performance/export", "inventory/export"]) {
      const response = await fetch(`${RAIZ}/api/admin/capture/${ruta}?storeId=${SUR}`, { headers: { Cookie: cookie } });
      assert.equal(response.status, 401, ruta);
    }
  }
});

/* ─── sesión de la app nativa ─────────────────────────────────────────────── */

/*
 * ⚠️ Vive aquí, y no en su propio archivo, porque necesita un servidor real y
 * levantar un segundo `next dev` duplicaría el tiempo de la CI. Lo que prueba es
 * de sesión, no de aislamiento: que el token por cabecera abra la puerta que
 * `middleware.ts` cierra a todo `/api/*`.
 */
test("⚠️ la app entra con token por cabecera, sin una sola cookie", async (t) => {
  if (saltar) return t.skip(motivoSalto);

  // 1. El login solo entrega el token en el cuerpo si el cliente lo pide.
  const conCliente = await fetch(`${RAIZ}/api/auth/employee-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-clarvex-cliente": "movil" },
    body: JSON.stringify({ action: "login", employeeNumber: "TEST-GER-001", pin: "1234" })
  });
  const cuerpo = (await conCliente.json()) as { token?: string };
  assert.equal(conCliente.status, 200);
  assert.ok(cuerpo.token, "la app pidió el token y no llegó");

  // 2. Un login normal de navegador NO lo trae: la cookie sigue siendo httpOnly.
  const comoWeb = await fetch(`${RAIZ}/api/auth/employee-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "login", employeeNumber: "TEST-GER-001", pin: "1234" })
  });
  const cuerpoWeb = (await comoWeb.json()) as { token?: string };
  assert.equal(comoWeb.status, 200);
  assert.equal(cuerpoWeb.token, undefined, "el token no puede viajar en el cuerpo de un login web");

  // 3. Con el token y SIN cookie, el middleware deja pasar y la ruta responde.
  const respuesta = await fetch(`${RAIZ}/api/app-data`, {
    headers: { Authorization: `Bearer ${cuerpo.token}` }
  });
  const crudo = await respuesta.text();
  assert.equal(respuesta.status, 200, crudo.slice(0, 300));
  assert.ok(crudo.includes("test-manager-1"), "debería ver a su propia tienda");

  // 4. Y sigue acotada a su tienda: el token no relaja el aislamiento.
  for (const huella of HUELLAS_AJENAS) {
    assert.ok(!crudo.includes(huella), `la respuesta trae "${huella}", que es de la tienda vecina`);
  }

  // 5. Sin token y sin cookie, la puerta sigue cerrada.
  const sinNada = await fetch(`${RAIZ}/api/app-data`);
  assert.equal(sinNada.status, 401, "sin credenciales tiene que seguir siendo 401");
  await sinNada.text();

  // 6. Un Bearer que no es un JWT tampoco abre nada.
  const basura = await fetch(`${RAIZ}/api/app-data`, {
    headers: { Authorization: "Bearer no-es-un-token-de-sesion" }
  });
  assert.equal(basura.status, 401);
  await basura.text();
});

test("Mi día cuenta todo y Pendientes pagina solo los cerrados sin traer otros historiales", async t => {
  if (saltar) return t.skip(motivoSalto);
  const headers = { Cookie: await entrar("TEST-ADV-001") };
  const userId = "test-advisor-1";
  const date = new Date(dashboardDateKey());
  await prisma.pending.createMany({ data: Array.from({ length: 36 }, (_, i) => ({
    storeId: NORTE, ownerId: i === 35 ? "test-manager-1" : userId, title: "Tarea " + i,
    description: "Prueba", category: "OPERACION" as const, priority: "ALTA" as const,
    dueDate: date, status: i < 8 ? "PENDIENTE" as const : "COMPLETADO" as const
  })) });
  for (let i = 0; i < 6; i++) {
    await prisma.announcement.create({ data: {
      authorId: "test-manager-1", storeId: NORTE, title: "Aviso " + i, body: "Texto",
      createdAt: new Date(date.getTime() + i * 1000), ...(i ? { reads: { create: { userId } } } : {})
    } });
  }
  const { end } = retailMonthBoundsFor(date);
  await prisma.kudo.createMany({ data: Array.from({ length: 53 }, (_, i) => ({
    fromUserId: "test-manager-1", toUserId: userId, emoji: "👏", storeId: NORTE,
    createdAt: new Date(end.getTime() + (i === 52 ? 30 : 29) * 3600000)
  })) });
  const myDay = await fetch(RAIZ + "/api/mi-dia", { headers });
  assert.equal(myDay.status, 200);
  const data = await myDay.json();
  assert.equal(data.counts.openPendings, 8);
  assert.equal(data.pendings.length, 5);
  assert.equal(data.counts.unreadAnnouncements, 1);
  assert.equal(data.kudos.recibidosMes, 52);
  const first = await (await fetch(RAIZ + "/api/app-data?scope=pendings", { headers })).json();
  assert.equal(first.pendings.length, 33);
  for (const k of ["kpis", "logEntries", "schedules", "plans", "evidences", "announcements"]) assert.deepEqual(first[k], []);
  const next = await (await fetch(RAIZ + "/api/app-data?scope=pendings&before=" + first.nextPendingCursor, { headers })).json();
  assert.equal(next.pendings.length, 2);
  assert.equal(next.nextPendingCursor, null);
  const all = [...first.pendings, ...next.pendings];
  assert.equal(new Set(all.map(p => p.id)).size, 35);
  assert.ok(all.every(p => p.ownerId === userId));
});

test("Bitácora con respuestas perdidas crea solo un registro, comentario y foto", async t => {
  if (saltar) return t.skip(motivoSalto);
  const Cookie = await entrar("TEST-GER-001");
  const post = (route: string, body: object) => fetch(RAIZ + "/api/" + route, {
    method: "POST",
    headers: { Cookie, "Idempotency-Key": "test-bitacora-001-" + route.replace("/", "-"),
      ...(body instanceof FormData ? {} : { "Content-Type": "application/json" }) },
    body: body instanceof FormData ? body : JSON.stringify(body)
  });
  const entry = { category: "Cierre", description: "Prueba de guardado único" };
  const log = await post("logs", entry);
  assert.equal(log.status, 201);
  const { logEntry } = await log.json();
  assert.equal((await (await post("logs", entry)).json()).logEntry.id, logEntry.id);
  assert.equal((await post("logs", { ...entry, description: "Otro registro" })).status, 409);
  for (let i = 0; i < 2; i++) {
    const comment = await post("comments", { logEntryId: logEntry.id, body: "Comentario único" });
    assert.equal(comment.status, 201);
    const form = new FormData();
    form.set("logEntryId", logEntry.id);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
    form.set("files", new Blob([png], { type: "image/png" }), "prueba.png");
    const photo = await post("evidences/upload", form);
    assert.equal(photo.status, 201, await photo.text());
  }
  assert.equal(await prisma.storeLog.count({ where: { storeId: NORTE, description: entry.description } }), 1);
  assert.equal(await prisma.comment.count({ where: { logEntryId: logEntry.id } }), 1);
  assert.equal(await prisma.evidence.count({ where: { logEntryId: logEntry.id } }), 1);
});

test("Bitácora confirma el contenido original tras perder las tres respuestas y editar el borrador", async t => {
  if (saltar) return t.skip(motivoSalto);
  const cookie = await entrar("TEST-GER-001");
  const enviar = globalThis.fetch;
  const perdidas = new Set<string>();
  const estados: number[] = [];
  t.mock.method(globalThis, "fetch", async (ruta: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    headers.set("Cookie", cookie);
    const respuesta = await enviar(RAIZ + ruta, { ...init, headers });
    estados.push(respuesta.status);
    if (respuesta.ok && !perdidas.has(ruta)) {
      perdidas.add(ruta);
      await respuesta.text();
      throw new Error("Se perdió la respuesta después de guardar");
    }
    return respuesta;
  });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  const borrador = {
    category: "Cierre", description: "Cierre con red intermitente", comment: "Nota inicial",
    evidence: new File([png], "inicial.png", { type: "image/png" }), evidenceNote: "Imagen inicial"
  };
  let progreso: ProgresoRegistro | null = null;
  const guardar = () => guardarRegistro(borrador, progreso, paso => { progreso = paso; });
  const campos = () => camposBitacora(progreso, false);
  await assert.rejects(guardar(), /registro/);
  assert.deepEqual(campos(), {
    registroBloqueado: true, comentarioBloqueado: false, fotoBloqueada: false, reintentar: true
  });
  borrador.description = "Texto corregido";
  borrador.category = "Apertura";
  await assert.rejects(guardar(), /comentario/);
  assert.equal(campos().comentarioBloqueado, true);
  assert.equal(campos().fotoBloqueada, false);
  borrador.comment = "Otro comentario";
  await assert.rejects(guardar(), /foto/);
  assert.equal(campos().fotoBloqueada, true);
  borrador.evidence = new File(["otra"], "otra.png", { type: "image/png" });
  borrador.evidenceNote = "Nota corregida";
  const registro = await guardar();
  assert.deepEqual(estados, [201, 201, 201, 201, 201, 201]);
  assert.equal(registro.description, "Cierre con red intermitente");
  assert.equal(registro.category, "Cierre");
  assert.equal(await prisma.storeLog.count({
    where: { storeId: NORTE, description: { in: [registro.description, borrador.description] } }
  }), 1);
  const where = { logEntryId: registro.id };
  assert.deepEqual(await prisma.comment.findMany({ where, select: { body: true } }), [{ body: "Nota inicial" }]);
  assert.deepEqual(await prisma.evidence.findMany({ where, select: { note: true } }), [{ note: "Imagen inicial" }]);
});

test("el buzón guarda la opinión una sola vez, con su tienda y su autor", async t => {
  if (saltar) return t.skip(motivoSalto);
  if (!opinionAbierta()) return t.skip("el buzón está cerrado");
  const Cookie = await entrar("TEST-ADV-001");
  const enviar = (texto: string, cookie = Cookie) => fetch(RAIZ + "/api/feedback", {
    method: "POST", body: JSON.stringify({ texto }),
    headers: { ...(cookie ? { Cookie: cookie } : {}), "Content-Type": "application/json", "Idempotency-Key": "test-opinion-app-001" }
  });
  const leer = async (cookie: string) => (await fetch(RAIZ + "/api/feedback", { headers: { Cookie: cookie } })).json();
  assert.equal((await enviar("Sin sesión", "")).status, 401);
  assert.equal((await enviar("  a ")).status, 400);
  assert.deepEqual(await leer(Cookie), { abierta: true, enviada: false });
  assert.equal((await enviar("Me sirven los horarios")).status, 201);
  assert.equal((await enviar("Me sirven los horarios")).status, 201);
  assert.deepEqual(await leer(Cookie), { abierta: true, enviada: true });
  assert.deepEqual(await leer(await entrar("TEST-GER-001")), { abierta: true, enviada: false });
  const guardadas = await prisma.auditLog.findMany({
    where: { action: ACCION_FEEDBACK }, select: { storeId: true, actorId: true, entityId: true, detail: true }
  });
  assert.deepEqual(guardadas, [{ storeId: NORTE, actorId: "test-advisor-1", entityId: "app", detail: "Me sirven los horarios" }]);
});

test("leer la notificación de un comunicado lo confirma, y confirmarlo apaga la notificación", async t => {
  if (saltar) return t.skip(motivoSalto);
  const Cookie = await entrar("TEST-ADV-001");
  const userId = "test-advisor-1";
  const crear = async (title: string) => {
    const comunicado = await prisma.announcement.create({ data: { storeId: NORTE, authorId: "test-manager-1", title, body: "Prueba" } });
    const aviso = await prisma.notification.create({ data: { storeId: NORTE, userId, type: "NEW_ANNOUNCEMENT", title: "Nuevo comunicado", body: title } });
    return { comunicado, aviso };
  };
  const post = async (ruta: string, body?: object) => {
    const r = await fetch(RAIZ + "/api/" + ruta, { method: "POST", headers: { Cookie, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
    assert.equal(r.status, 200, await r.text());
  };
  const lectura = (announcementId: string) => prisma.announcementRead.findMany({ where: { announcementId, userId }, select: { readAt: true } });
  const [uno, dos, tres] = [await crear("Lectura uno"), await crear("Lectura dos"), await crear("Lectura tres")];

  await post(`notifications/${uno.aviso.id}/read`);
  assert.equal((await lectura(uno.comunicado.id)).length, 1);
  assert.equal((await lectura(dos.comunicado.id)).length, 0);

  await post(`announcements/${dos.comunicado.id}/read`, { read: true });
  const primera = await lectura(dos.comunicado.id);
  await post(`announcements/${dos.comunicado.id}/read`, { read: true });
  assert.deepEqual(await lectura(dos.comunicado.id), primera);
  assert.ok((await prisma.notification.findUniqueOrThrow({ where: { id: dos.aviso.id } })).readAt);
  assert.equal((await prisma.notification.findUniqueOrThrow({ where: { id: tres.aviso.id } })).readAt, null);

  await post("notifications/read-all");
  assert.equal((await lectura(tres.comunicado.id)).length, 1);
  assert.equal(await prisma.announcementRead.count({ where: { announcementId: tres.comunicado.id, userId: { not: userId } } }), 0);
});

test("Mi día distingue los ceros de Retool de un corte POS en cero y de una corrección", async t => {
  if (saltar) return t.skip(motivoSalto);
  const headers = { Cookie: await entrar("TEST-GER-001") };
  const advisor = { Cookie: await entrar("TEST-ADV-001") };
  const row = { employeeNumber: "TEST-ADV-001", date: dashboardDateKey(), dailyGoal: 300 };
  const zeros = { ...row, dailySales: 0, transactions: 0, pieces: 0 };
  const stored = () => prisma.kpi.findUniqueOrThrow({
    where: { userId_date: { userId: "test-advisor-1", date: new Date(row.date) } }
  });
  const save = async (entry: typeof row & { dailySales?: number; transactions?: number; pieces?: number }, corte?: object) => {
    const result = await captura("kpis", { storeId: NORTE, entries: [entry], corte });
    assert.equal(result.status, 200, await result.text());
  };
  const read = async (who = headers) => {
    const result = await fetch(RAIZ + "/api/mi-dia", { headers: who });
    assert.equal(result.status, 200);
    return result.json();
  };
  await save(zeros);
  assert.equal((await stored()).salesCapturedAt, null);
  await save({ ...zeros, dailyGoal: 350 });
  assert.equal((await stored()).salesCapturedAt, null);
  const pending = await read();
  assert.equal(pending.metaTienda, 350);
  assert.equal(pending.tienda, null);
  const personal = await read(advisor);
  assert.equal(personal.performance.captured, false);
  assert.equal(personal.metaTienda, undefined);
  const token = firmarLectura({
    storeId: NORTE, date: row.date, revision: 0, conIva: 0, sinIva: 0,
    ventas: [{ employeeNumber: row.employeeNumber, dailySales: 0 }], externas: []
  }, CAPTURE_SECRET);
  await save(zeros, { token, actor: "test-ci", asignaciones: [] });
  assert.ok((await stored()).salesCapturedAt);
  assert.equal((await read()).tienda.venta, 0);
  assert.equal((await read(advisor)).performance.captured, true);
  await save({ ...row, dailySales: 30, transactions: 1, pieces: 1 });
  await save({ ...row, dailyGoal: 200 });
  const changed = await read();
  assert.equal(changed.tienda.venta, 30);
  assert.equal(changed.tienda.meta, 200);
  // Una venta histórica sin sello también admite una corrección a cero.
  await prisma.kpi.update({ where: { id: (await stored()).id }, data: { salesCapturedAt: null } });
  await save(zeros);
  const corrected = await stored();
  assert.ok(corrected.salesCapturedAt);
  assert.deepEqual([Number(corrected.dailySales), corrected.transactions, corrected.pieces], [0, 0, 0]);
  assert.equal((await read(advisor)).performance.captured, true);
});

test("dos primeros guardados simultáneos de fechas distintas no mezclan las cuotas", async t => {
  if (saltar) return t.skip(motivoSalto);
  const guardar = (start: string) => captura("weekly-performance", {
    storeId: SUR, reportWeekStart: "2026-07-26", quotaWeekStart: start, scope: "quota", actor: "test-ci",
    minimums: Object.fromEntries(Array.from({ length: 7 }, (_, i) =>
      [new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10), 100]))
  });
  const responses = await Promise.all([guardar("2026-08-02"), guardar("2026-08-09")]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  const row = await prisma.weeklyPerformanceClose.findUniqueOrThrow({
    where: { storeId_weekStart: { storeId: SUR, weekStart: new Date("2026-07-26") } }
  });
  const start = (row.plan as { quotaWeekStart: string }).quotaWeekStart;
  const goals = await prisma.kpi.findMany({
    where: { userId: "test-advisor-3", dailyGoal: 115 }, orderBy: { date: "asc" }
  });
  assert.equal(goals.length, 7);
  const days = Array.from({ length: 7 }, (_, i) =>
    new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10));
  assert.deepEqual(goals.map(goal => goal.date.toISOString().slice(0, 10)), days);
  const repeat = await guardar(start);
  assert.equal(repeat.status, 200, await repeat.text());
  const report = await captura("weekly-performance", {
    storeId: SUR, reportWeekStart: "2026-07-26", quotaWeekStart: start,
    scope: "report", actor: "test-ci", minimums: {}
  });
  assert.equal(report.status, 200, await report.text());
  const after = await prisma.kpi.findMany({
    where: { userId: "test-advisor-3", date: { in: days.map(day => new Date(day)) } },
    orderBy: { date: "asc" }
  });
  assert.deepEqual(after.map(row => Number(row.dailyGoal)), Array(7).fill(115));
});

test("publicar horarios: guardar no avisa, publicar sí, una sola vez y solo lo que se revisó", async t => {
  if (saltar) return t.skip(motivoSalto);
  const dia = new Date(`${dashboardDateKey()}T00:00:00Z`);
  const domingo = new Date(dia.getTime() - dia.getUTCDay() * 86400000).toISOString().slice(0, 10);
  const guardar = (startTime: string) => captura("schedules", { storeId: NORTE, entries: [
    { employeeNumber: "TEST-ADV-001", date: domingo, status: "WORKING", startTime, endTime: "21:00" }
  ] });
  const estado = async (storeId = NORTE) => {
    const r = await fetch(`${RAIZ}/api/admin/capture/schedules/publicar?storeId=${storeId}&semana=${domingo}`,
      { headers: { Authorization: `Bearer ${CAPTURE_SECRET}` } });
    const json = await r.json();
    assert.equal(r.status, 200, JSON.stringify(json));
    return json as { version: string; pendientes: Array<{ nombre: string; nueva: boolean; cambios: string[] }> };
  };
  const publicar = (version: string, semana = domingo) =>
    captura("schedules/publicar", { storeId: NORTE, semana, version, alGrupo: true });
  const publicados = () => prisma.retailAlertLog.count({ where: { storeId: NORTE, alertType: "HORARIOS_PUBLICADOS" } });

  assert.equal((await guardar("10:30")).status, 200);
  const primero = await estado();
  assert.equal(primero.pendientes.length, 1);
  assert.equal(primero.pendientes[0].nueva, true);
  assert.equal(await publicados(), 0, "guardar no publica");
  assert.deepEqual((await estado(SUR)).pendientes, [], "la tienda vecina no tiene nada pendiente");

  // Doble toque: solo uno publica.
  const dobles = await Promise.all([publicar(primero.version), publicar(primero.version)]);
  assert.deepEqual(dobles.map(r => r.status), [200, 200]);
  const cuentas = await Promise.all(dobles.map(async r => (await r.json()).personas as number));
  assert.equal(cuentas.reduce((a, b) => a + b, 0), 1);
  assert.equal(await publicados(), 1);
  assert.deepEqual((await estado()).pendientes, []);

  assert.equal((await guardar("11:30")).status, 200);
  const segundo = await estado();
  assert.match(segundo.pendientes[0].cambios.join(), /10:30 am – 9:00 pm → 11:30 am – 9:00 pm/);
  assert.equal((await publicar(primero.version)).status, 409, "no se publica algo distinto de lo revisado");
  assert.equal((await publicar(segundo.version)).status, 200);

  // Cambiarlo y regresarlo antes de publicar no deja nada por avisar.
  await guardar("09:30");
  await guardar("11:30");
  assert.deepEqual((await estado()).pendientes, []);
  assert.equal((await publicar(segundo.version, "2026-08-02")).status, 422);
  assert.equal((await publicar(segundo.version, "2026-08-03")).status, 400);
  const sinSecreto = await fetch(`${RAIZ}/api/admin/capture/schedules/publicar?storeId=${NORTE}&semana=${domingo}`,
    { headers: { Cookie: await entrar("TEST-GER-001") } });
  assert.equal(sinSecreto.status, 401);
});

test("Wrapped: cada quien recibe su año, y de sus compañeros solo el lugar", async t => {
  if (saltar) return t.skip(motivoSalto);
  const anio = anioDelWrapped(new Date());
  const semanaDe = (dia: Date) => {
    const weekStart = new Date(dia.getTime() - dia.getUTCDay() * 86400000);
    return { weekNumber: 9 + Math.floor((dia.getUTCDate() - 1) / 7), weekStart, weekEnd: new Date(weekStart.getTime() + 6 * 86400000) };
  };
  // 27,777.75 contra un mínimo de 20,000 es 138.9 %: nivel más alto, 2 %.
  await prisma.commissionRule.createMany({ data: [
    { storeId: SUR, role: "ASESOR", minAchievement: 0, commissionPercent: 1 },
    { storeId: NORTE, role: "ASESOR", minAchievement: 0, maxAchievement: 99.99, commissionPercent: 1 },
    { storeId: NORTE, role: "ASESOR", minAchievement: 100, commissionPercent: 2 }
  ] });
  // Marzo entero queda dentro del año retail, y ninguna otra prueba escribe ahí.
  const sembrar = (userId: string, storeId: string, venta: number) => prisma.kpi.createMany({
    data: Array.from({ length: 25 }, (_, i) => ({
      userId, storeId, date: new Date(Date.UTC(anio, 2, i + 2)), dailySales: venta, monthlySales: 0, dailyGoal: 1000, monthlyGoal: 0,
      avgTicket: 0, upt: 0, pieces: 2, transactions: 1, ranking: 0, commissionMinimum: 20000,
      ...semanaDe(new Date(Date.UTC(anio, 2, i + 2)))
    }))
  });
  await sembrar("test-advisor-1", NORTE, 1111.11);
  await sembrar("test-advisor-2", NORTE, 7777.77);
  await sembrar("test-advisor-3", SUR, 9999.99);

  const pedir = async (numero: string) => {
    // El id de otra persona en la dirección no cambia de quién es la respuesta.
    const r = await fetch(`${RAIZ}/api/wrapped?userId=test-advisor-2`, { headers: { Cookie: await entrar(numero) } });
    const texto = await r.text();
    assert.equal(r.status, 200, texto);
    return { texto, wrapped: JSON.parse(texto).wrapped as Wrapped };
  };
  const { texto, wrapped } = await pedir("TEST-ADV-001");
  assert.equal(wrapped.meses.find(m => m.mes === 2)?.venta, 27777.75);
  assert.deepEqual(wrapped.lugar, { puesto: 2, de: 2 });
  assert.equal(wrapped.comparacion, null);
  assert.equal(wrapped.comision?.meses.find(m => m.mes === 2)?.monto, 555.56);
  assert.ok(!texto.includes("3888.89"), "se filtró la comisión de un compañero");
  for (const ajeno of [...HUELLAS_AJENAS, "test-advisor-2", "7777.77", "194444.25", "9999.99"]) {
    assert.ok(!texto.includes(ajeno), `se filtró ${ajeno}`);
  }
  const vecino = (await pedir("TEST-ADV-003")).wrapped;
  assert.equal(vecino.lugar, null, "la tienda vecina no compite");
  assert.equal(vecino.comision, null, "sin permiso no hay comisiones");
  assert.equal((await fetch(`${RAIZ}/api/wrapped`)).status, 401);
});

test("marbetes contados sin señal: dos personas a la vez, repeticiones, otra tienda y conteo cerrado", async t => {
  if (saltar) return t.skip(motivoSalto);
  await prisma.cycleCountTag.createMany({ data: [
    { id: "test-marbete-7", storeId: NORTE, number: 7, zone: "PISO" },
    { id: "test-marbete-8", storeId: NORTE, number: 8, zone: "PISO" }
  ] });
  // El seed deja sin PIN a la segunda asesora a propósito: se le presta el de la primera.
  const { pinHash } = await prisma.user.findUniqueOrThrow({ where: { id: "test-advisor-1" } });
  await prisma.user.update({ where: { id: "test-advisor-2" }, data: { pinHash } });
  t.after(() => prisma.user.update({ where: { id: "test-advisor-2" }, data: { pinHash: null } }));
  const fisico = await prisma.cycleCount.create({ data: { storeId: NORTE, date: new Date("2026-08-05T00:00:00Z") } });
  const entregar = async (numero: string, datos: Record<string, unknown>, clave: string) => {
    const form = new FormData();
    form.append("datos", JSON.stringify({ slot: 1, intencion: "nuevo", contadoEn: Date.now() - 60_000, ...datos }));
    const r = await fetch(`${RAIZ}/api/conteos/sin-senal`, {
      method: "POST", body: form, headers: { Cookie: await entrar(numero), "Idempotency-Key": `marbete-sin-senal-${clave}` }
    });
    return { status: r.status, body: await r.json() as { slot?: number; movido?: boolean; error?: string } };
  };
  const uno = { tipo: "fisico", countId: fisico.id, tagId: "test-marbete-7", userId: "test-advisor-1", pieces: 12 };
  const dos = { ...uno, userId: "test-advisor-2", pieces: 14 };

  // Entran antes: si no, el PIN de la segunda la retrasa y no se cruzan.
  await entrar("TEST-ADV-001");
  await entrar("TEST-ADV-002");
  // Los dos teléfonos recuperan la señal en el mismo instante.
  const juntas = await Promise.all([entregar("TEST-ADV-001", uno, "uno"), entregar("TEST-ADV-002", dos, "dos")]);
  assert.deepEqual(juntas.map(r => r.status), [200, 200], JSON.stringify(juntas));
  assert.deepEqual(juntas.map(r => r.body.slot).sort(), [1, 2]);
  // La respuesta se perdió y se repite: ni duplica ni ocupa otro conteo.
  await entregar("TEST-ADV-001", uno, "uno");
  const renglones = await prisma.cycleCountEntry.findMany({ where: { countId: fisico.id } });
  assert.equal(renglones.length, 1);
  assert.deepEqual([renglones[0].count1, renglones[0].count2].sort(), [12, 14]);
  assert.equal(renglones[0].count3, null);

  assert.equal((await entregar("TEST-ADV-002", uno, "ajena")).status, 403, "nadie firma lo que contó otra persona");
  assert.equal((await entregar("TEST-ADV-003", { ...uno, userId: "test-advisor-3" }, "vecina")).status, 404);
  await prisma.cycleCount.update({ where: { id: fisico.id }, data: { status: "CLOSED" } });
  const tarde = await entregar("TEST-ADV-001", { ...uno, tagId: "test-marbete-8" }, "tarde");
  assert.equal(tarde.status, 409);
  assert.match(tarde.body.error ?? "", /se cerró/);

  // Dama: nadie había abierto el conteo de hoy y los dos llegan juntos.
  const hoy = dashboardDateKey();
  const dama = { tipo: "diario", section: "DAMA", date: hoy, pieces: 5 };
  const dePronto = await Promise.all([
    entregar("TEST-ADV-001", { ...dama, number: 7, userId: "test-advisor-1" }, "dama-7"),
    entregar("TEST-ADV-002", { ...dama, number: 8, userId: "test-advisor-2" }, "dama-8")
  ]);
  assert.deepEqual(dePronto.map(r => r.status), [200, 200], JSON.stringify(dePronto));
  assert.equal(await prisma.cycleCount.count({ where: { storeId: NORTE, kind: "DIARIO", section: "DAMA" } }), 1);
  const posiciones = await prisma.cycleCountTag.findMany({ where: { storeId: NORTE, section: "DAMA" }, select: { sectionPosition: true } });
  assert.deepEqual(posiciones.map(p => p.sectionPosition).sort(), [1, 2]);
  assert.equal((await entregar("TEST-ADV-001", { ...dama, number: 7, userId: "test-advisor-1", date: "2026-01-01" }, "vieja")).status, 400);
});

test("lo escrito sin señal llega una sola vez, a nombre de quien lo hizo y sin pisar a nadie", async t => {
  if (saltar) return t.skip(motivoSalto);
  const entregar = async (numero: string, de: string, ruta: string, datos: unknown, clave: string) => {
    const form = new FormData();
    form.append("de", de);
    form.append("datos", JSON.stringify(datos));
    const r = await fetch(`${RAIZ}${ruta}`, {
      method: "POST", body: form, headers: { Cookie: await entrar(numero), "Idempotency-Key": `parte-tres-prueba-${clave}` }
    });
    return { status: r.status, body: await r.json() as { error?: string } };
  };
  const YO = ["TEST-ADV-001", "test-advisor-1"] as const;
  const gerente = await prisma.user.findFirstOrThrow({ where: { employeeNumber: "TEST-GER-001" } });
  const GER = ["TEST-GER-001", gerente.id] as const;

  // Enterado: repetido no duplica, y en otra cuenta no se firma.
  const aviso = await prisma.announcement.create({ data: { storeId: NORTE, authorId: gerente.id, title: "Aviso sin señal", body: "Texto" } });
  const leer = `/api/announcements/${aviso.id}/read`;
  assert.equal((await entregar("TEST-GER-001", YO[1], leer, { read: true }, "leer-ajeno")).status, 403);
  assert.equal((await entregar(...YO, leer, { read: true }, "leer")).status, 200);
  assert.equal((await entregar(...YO, leer, { read: true }, "leer")).status, 200);
  assert.deepEqual((await prisma.announcementRead.findMany({ where: { announcementId: aviso.id } })).map(l => l.userId), [YO[1]]);

  // Una reacción repetida no se quita sola.
  const reaccion = `/api/announcements/${aviso.id}/reactions`;
  for (let i = 0; i < 2; i++) assert.equal((await entregar(...YO, reaccion, { emoji: "👍", poner: true }, `reaccion-${i}`)).status, 200);
  assert.equal(await prisma.announcementReaction.count({ where: { announcementId: aviso.id } }), 1);

  // La respuesta se perdió y llega otra vez: un reconocimiento, no dos.
  const kudo = { toUserId: gerente.id, emoji: "⭐", message: "Sin señal" };
  const dobles = await Promise.all([entregar(...YO, "/api/kudos", kudo, "kudo"), entregar(...YO, "/api/kudos", kudo, "kudo")]);
  assert.ok(dobles.some(r => r.status === 201), JSON.stringify(dobles));
  assert.equal((await entregar(...YO, "/api/kudos", kudo, "kudo")).status, 201);
  assert.equal(await prisma.kudo.count({ where: { fromUserId: YO[1], message: "Sin señal" } }), 1);

  // Un rechazo suelta la clave: al corregir la causa, el mismo envío entra.
  const encuesta = await prisma.survey.create({ data: {
    storeId: NORTE, title: "Encuesta sin señal", active: false, authorId: gerente.id, questions: { create: [{ text: "¿Qué tal?", type: "RATING", order: 1 }] }
  }, include: { questions: true } });
  const respuesta = { answers: [{ questionId: encuesta.questions[0].id, rating: 5 }] };
  const responder = `/api/surveys/${encuesta.id}/respond`;
  assert.equal((await entregar(...YO, responder, respuesta, "encuesta")).status, 400);
  await prisma.survey.update({ where: { id: encuesta.id }, data: { active: true } });
  assert.equal((await entregar(...YO, responder, respuesta, "encuesta")).status, 201);
  assert.equal((await entregar(...YO, responder, respuesta, "encuesta")).status, 201, "la respuesta perdida no se lee como «ya respondiste»");
  assert.equal(await prisma.surveyResponse.count({ where: { surveyId: encuesta.id } }), 1);

  // Pendientes: se crea uno, se cierra, y no se reabre lo que otra persona ya cerró.
  const nuevo = { title: "Pendiente sin señal", description: "Prueba de la cola", category: "OPERACION", priority: "MEDIA", ownerId: YO[1], dueDate: dashboardDateKey(), tipo: "PENDIENTE" };
  for (let i = 0; i < 2; i++) assert.equal((await entregar(...GER, "/api/pendings", nuevo, "pendiente")).status, 201);
  const [pendiente, ...sobra] = await prisma.pending.findMany({ where: { title: nuevo.title } });
  assert.equal(sobra.length, 0);
  const estado = (antes: string, ahora: string) => `/api/pendings/${pendiente.id}/estado?antes=${antes}&ahora=${ahora}`;
  assert.equal((await entregar(...YO, estado("PENDIENTE", "COMPLETADO"), null, "estado-asesor")).status, 401);
  assert.equal((await entregar(...GER, estado("PENDIENTE", "COMPLETADO"), null, "estado-1")).status, 200);
  assert.equal((await entregar(...GER, estado("PENDIENTE", "COMPLETADO"), null, "estado-2")).status, 200, "repetirlo no es un conflicto");
  const tarde = await entregar(...GER, estado("PENDIENTE", "EN_PROCESO"), null, "estado-3");
  assert.equal(tarde.status, 409);
  assert.match(tarde.body.error ?? "", /Alguien lo cambió/);
  assert.equal((await prisma.pending.findUniqueOrThrow({ where: { id: pendiente.id } })).status, "COMPLETADO");
  assert.equal((await fetch(`${RAIZ}${estado("COMPLETADO", "PENDIENTE")}`, { method: "POST", headers: { Cookie: await entrar("TEST-GER-002") } })).status, 400,
    "sin cuerpo no se acepta");
  const vecina = await prisma.user.findFirstOrThrow({ where: { employeeNumber: "TEST-GER-002" } });
  assert.equal((await entregar("TEST-GER-002", vecina.id, estado("COMPLETADO", "PENDIENTE"), null, "estado-vecina")).status, 404);
});
