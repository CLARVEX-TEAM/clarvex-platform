import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createServer, request as pedir, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { SignJWT } from "jose";

/*
 * La app sin internet, contra el servidor construido.
 *
 * ⚠️ En medio va un servidor propio y no `setOffline`: se necesita cortar la red
 * TAMBIÉN al service worker, y poder publicar «otra versión» que borre los
 * archivos de la anterior, que es lo que un día dejó la app en blanco.
 */
const usuario = { id: "demo-1", name: "Alex Rivera", role: "ASESOR", employeeNumber: "1", avatar: "A", kpisEnabled: true, email: "alex@example.com" };
const hoy = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Monterrey" });
const mas = (dias: number) => new Date(Date.parse(`${hoy()}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
const jornada = (venta: number) => ({
  date: hoy(), user: usuario, store: { name: "Centro" }, device: { installationId: "pwa", profile: "PERSONAL", appVersion: "PWA" },
  shift: { status: "WORKING", start: "00:00", end: "23:59", zone: null, summary: "00:00–23:59" },
  performance: { captured: true, sales: venta, goal: 26800, progress: 80, transactions: 9, pieces: 17 },
  pendings: [], corrections: [], announcements: [], promociones: [],
  counts: { openPendings: 0, unreadAnnouncements: 0, unreadNotifications: 0, pendingCorrections: 0 },
  manana: { diaSemana: 1, turno: { status: "WORKING", start: "12:15", end: "21:00" }, uniforme: null, siguientes: [{ fecha: mas(2), turno: { status: "OFF", start: null, end: null } }] },
  attendance: null, uniform: null, plan: null,
  capabilities: { hasSalesTarget: true, canCorrectAttendance: false, canReviewCorrections: false, canOpenChecklist: false, canManageDevices: false }
});

const MESES = ["Diciembre 2026", "Noviembre 2026", "Octubre 2026"].map((label, i) => ({ label, start: `2026-${12 - i}-01`, end: `2026-${12 - i}-28` }));
/** Un punto PNG: basta para saber si la foto de verdad se pintó. */
const FOTO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
function kpis(fecha: string, semana: boolean) {
  const domingo = mas(-new Date(`${hoy()}T00:00:00Z`).getUTCDay());
  const own = {
    userId: usuario.id, userName: usuario.name, role: "ASESOR", avatar: "A", photoUrl: null, sales: 90_000, goal: 100_000, achievement: 90,
    transactions: 40, pieces: 80, upt: 2, aur: 1125, ept: 2250, conversion: null, traffic: null, ranking: 1, grossSales: null,
    orkestraSales: null, orkestraTransactions: null, orkestraPieces: null, crmTransactions: null, posTransactions: null,
    discountAmount: null, discountMargin: null, discountLimit: null, commissionAmount: 0, commissionPercent: 0, commissionMinimum: 80_000
  };
  return {
    period: semana ? "week" : "month", selectedDate: fecha, startDate: semana ? domingo : MESES[0].start, endDate: MESES[0].end, weekNumber: null, availableWeeks: [], availableRetailMonths: MESES,
    retailMonthLabel: MESES[0].label, workedDays: 20, currentUserId: usuario.id, role: "ASESOR", store: null, own, team: [own],
    commissionRules: [], commissionBasis: "MINIMO", hasDiscountSource: false, latestDiscountWeek: null
  };
}

class Tienda {
  red = true;
  version: 1 | 2 = 1;
  /** Un archivo de la versión nueva que nunca baja completo. */
  rota = false;
  sesion = true;
  venta = 21_400;
  /** Todo lo que se le ha preguntado al servidor, con sus parámetros. */
  pedidas: string[] = [];
  /** Lo que llegó por la cola, ya sin el sobre del formulario. */
  entregas: Array<{ clave: string; ruta: string; de?: string; datos: Record<string, unknown> }> = [];
  /** Con quién se entra. */
  puesto = "ASESOR";
  /** Lo que contesta el servidor a esas entregas. */
  rechazo: string | null = null;
  /** Un mes que el servidor no alcanza a contestar. */
  mesCaido: string | null = null;
  servidor!: Server;
  url = "";

  async abrir(destino: string) {
    const real = new URL(destino);
    this.servidor = createServer((req, res) => {
      if (!this.red) return void req.socket.destroy();
      const ruta = new URL(req.url!, "http://x").pathname;
      if (ruta.startsWith("/api/") && req.method === "GET") this.pedidas.push(req.url!);
      if (String(req.headers["content-type"]).startsWith("multipart/form-data")) {
        const partes: Buffer[] = [];
        req.on("data", (p: Buffer) => partes.push(p));
        req.on("end", () => {
          const cuerpo = Buffer.concat(partes).toString("utf8");
          const campo = (nombre: string) => new RegExp(`name="${nombre}"\r\n\r\n(.*)\r\n`).exec(cuerpo)?.[1];
          this.entregas.push({
            clave: String(req.headers["idempotency-key"]), ruta: req.url!, de: campo("de"),
            datos: JSON.parse(campo("datos") ?? "null") as Record<string, unknown>
          });
          res.writeHead(this.rechazo ? 409 : 200, { "Content-Type": "application/json" }).end(JSON.stringify(this.rechazo ? { error: this.rechazo } : { ok: true }));
        });
        return;
      }
      if (ruta === "/api/files/photo") return void res.writeHead(200, { "Content-Type": "image/png" }).end(FOTO);
      if (ruta === "/api/kpis") {
        const pregunta = new URL(req.url!, "http://x").searchParams;
        const fecha = pregunta.get("date")!;
        const cayo = fecha === this.mesCaido;
        return void res.writeHead(cayo ? 500 : 200, { "Content-Type": "application/json" }).end(JSON.stringify(cayo ? {} : kpis(fecha, pregunta.get("period") === "week")));
      }
      if (ruta.startsWith("/api/")) return void this.api(ruta, res);
      const nueva = this.version === 2;
      // Al publicar, los archivos de la versión anterior dejan de existir.
      if (nueva && ruta.startsWith("/_next/static/chunks/")) return void res.writeHead(404).end();
      if (nueva && this.rota && ruta.startsWith("/_next/static/chunkz/app/horarios/")) return void res.writeHead(500).end();
      const salida = pedir({
        host: real.hostname, port: real.port, method: req.method, path: req.url!.replaceAll("static/chunkz", "static/chunks"),
        headers: { ...req.headers, "accept-encoding": "identity" }
      }, (origen) => {
        const tipo = String(origen.headers["content-type"] ?? "");
        const texto = nueva && /html|javascript|component|css|json/.test(tipo) && ruta !== "/sw.js";
        if (!texto) { res.writeHead(origen.statusCode!, origen.headers); origen.pipe(res); return; }
        const partes: Buffer[] = [];
        origen.on("data", (p: Buffer) => partes.push(p));
        origen.on("end", () => {
          const cuerpo = Buffer.concat(partes).toString("utf8").replaceAll("static/chunks", "static/chunkz").replaceAll(build, buildNuevo);
          const { "content-length": _largo, ...cabeceras } = origen.headers;
          res.writeHead(origen.statusCode!, cabeceras).end(cuerpo);
        });
      });
      salida.on("error", () => res.destroy());
      req.pipe(salida);
    });
    await new Promise<void>((listo) => this.servidor.listen(0, "127.0.0.1", listo));
    this.url = `http://localhost:${(this.servidor.address() as AddressInfo).port}`;
  }

  private api(ruta: string, res: import("node:http").ServerResponse) {
    const json = (cuerpo: unknown, estado = 200) => void res.writeHead(estado, { "Content-Type": "application/json" }).end(JSON.stringify(cuerpo));
    if (!this.sesion) return json({ error: "Sesion requerida." }, 401);
    if (ruta === "/api/auth/session") return json({ user: { ...usuario, role: this.puesto } });
    if (ruta === "/api/legal/accept") return json({ accepted: true });
    if (ruta === "/api/version") return json({ buildId: this.version === 2 ? buildNuevo : build });
    if (ruta === "/api/mi-dia") return json({
      ...jornada(this.venta), user: { ...usuario, role: this.puesto },
      promociones: [{ id: "promo1", title: "Rebaja de invierno", body: "50 % en abrigos.", read: false, vence: mas(3), imageUrl: null }]
    });
    if (ruta === "/api/schedules") return json({
      weekStart: mas(0), weekEnd: mas(6), availableWeeks: [], companeros: [],
      schedules: [{ userId: usuario.id, id: "1", userName: usuario.name, userRole: "ASESOR", date: hoy(), status: "WORKING", startTime: "11:45", endTime: "20:15", zone: "Piso" }]
    });
    if (ruta === "/api/conteos") return json({ totalTags: 2, counts: [{ id: "conteo1", date: hoy(), status: "OPEN", theoretical: null, counted: 0, totalTags: 2, pieces: 0 }] });
    if (ruta === "/api/conteos/conteo1") return json({
      count: { id: "conteo1", date: hoy(), status: "OPEN", theoretical: null, theoreticalSource: null, theoreticalRound: null, notes: null, noUpcItems: [] },
      tags: [{ id: "t1", number: 41, zone: "PISO", label: null }, { id: "t2", number: 42, zone: "PISO", label: null }], entries: []
    });
    // El conteo de dama que quedó guardado es el de AYER.
    if (ruta === "/api/conteos/diario") return json({
      section: "DAMA", date: mas(-1), countId: "ayer", status: "OPEN", previousDate: null,
      rows: [{ number: 9, position: 1, label: null, previous: null, current: 30, count1: 30, count2: null, count3: null, needsRecount: false, reason: null, reasonRef: null }],
      summary: { tags: 1, counted: 1, pieces: 30, drops: 0, gains: 0, net: 0, unexplained: 0, toReview: 0 }
    });
    if (ruta === "/api/kpis/dias") return json({ gerencia: false, dias: [{ fecha: "2026-12-05", venta: 7654, meta: 6000, tickets: 4, piezas: 9, trafico: null, alcance: 127.6, capturado: true, personas: [] }] });
    if (ruta === "/api/kpis/history") return json({ weeks: [{ weekNumber: 48, weekStart: "2026-11-29", weekEnd: "2026-12-05", sales: 5, goal: 5, achievement: 100, transactions: 1, pieces: 1, traffic: null, upt: 1, aur: 1, ept: 1, conversion: null }] });
    if (ruta === "/api/beneficios") return json({ hoy: hoy(), portal: "https://example.com", axo: [], destacados: [], resto: [], categorias: [] });
    if (ruta === "/api/uniforms") return json({ uniforms: [], variant: null });
    if (ruta === "/api/notifications") return json({ notifications: [] });
    if (ruta === "/api/kudos") return json({ kudos: [], topWeek: null });
    return json(ruta === "/api/app-data" ? {
      users: [{ ...usuario, role: this.puesto }, { ...usuario, id: "demo-2", name: "Dana Ruiz", photoUrl: "https://b.acct.r2.cloudflarestorage.com/stores/s/profiles/dana-1.jpg?X-Amz-Signature=abc" }], announcements: [],
      pendings: [{ id: "p1", title: "Contar bodega", description: "Antes del cierre", category: "inventario", priority: "alta", ownerId: "demo-2", status: "pendiente", dueDate: hoy() }]
    } : {}, ruta === "/api/app-data" ? 200 : 404);
  }

  cerrar() { this.servidor.closeAllConnections(); this.servidor.close(); }
}

let build = "";
let buildNuevo = "";
let tienda: Tienda;

test.beforeEach(async ({ context, baseURL }) => {
  build ||= ((await (await fetch(`${baseURL}/api/version`)).json()) as { buildId: string }).buildId;
  buildNuevo = "z" + build.slice(1);
  tienda = new Tienda();
  await tienda.abrir(baseURL!);
  const token = await new SignJWT({ ...usuario, role: tienda.puesto, userId: usuario.id, storeId: "s", sessionVersion: 0 })
    .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET ?? "playwright-secret-de-32-caracteres-min"));
  await context.addCookies([
    { name: "clarvex.session", value: token, url: tienda.url },
    { name: "clarvex_instalada", value: "1", url: tienda.url }
  ]);
  await context.addInitScript(() => {
    sessionStorage.setItem("clarvex-splash", "1");
    localStorage.setItem("clarvex-whatsnew-2026-08-captura-propia", "1");
  });
});
test.afterEach(() => tienda.cerrar());

/** Corta (o devuelve) la red al servidor y se lo dice al navegador, como hace el teléfono. */
async function red(context: BrowserContext, hay: boolean) {
  tienda.red = hay;
  await context.setOffline(!hay);
}
const guardadas = (page: Page) => page.evaluate(async () => {
  const listas: string[] = [];
  for (const nombre of await caches.keys()) if (nombre.startsWith("clarvex-pantallas-") && await (await caches.open(nombre)).match("/__listo")) listas.push(nombre);
  return listas;
// La primera vez la app se recarga una vez al estrenar el service worker: se vuelve a preguntar.
}).catch((error: Error) => { if (/context was destroyed/.test(error.message)) return []; throw error; });
const consultas = (page: Page) => page.evaluate(async () => await caches.has("clarvex-datos-v1")
  ? (await (await caches.open("clarvex-datos-v1")).keys()).map((r) => new URL(r.url).pathname) : [])
  .catch((error: Error) => { if (/context was destroyed/.test(error.message)) return ["recargando"]; throw error; });

/** Los avisos son lo último que se adelanta. ⚠️ La campana pide lo mismo con `?limit=1`: esa no cuenta. */
async function descargado(page: Page) {
  await expect.poll(() => tienda.pedidas.includes("/api/notifications"), { timeout: 30_000 }).toBe(true);
  await expect.poll(() => consultas(page), { timeout: 20_000 }).toContain("/api/notifications");
}
/** Abre con señal y espera a que la versión quede guardada. */
async function conSenal(context: BrowserContext, nombre: string) {
  const page = await context.newPage();
  await page.goto(`${tienda.url}/`);
  await expect(page.locator(".paisaje-jornada")).toBeVisible();
  await expect.poll(() => guardadas(page), { timeout: 40_000 }).toEqual([`clarvex-pantallas-${nombre}`]);
  return page;
}
/** La app cerrada del todo y vuelta a abrir. */
async function abrirDeNuevo(context: BrowserContext, ruta = "/") {
  const page = await context.newPage();
  const errores: string[] = [];
  page.on("pageerror", (error) => errores.push(error.message));
  await page.goto(`${tienda.url}${ruta}`);
  return { page, errores };
}

test("la app abre cerrada y sin internet, y se recorre completa", async ({ context }, info) => {
  test.setTimeout(90_000);
  const primera = await conSenal(context, build);
  // Las consultas se bajan solas: nadie ha abierto Horarios todavía.
  await descargado(primera);
  await primera.close();

  await red(context, false);
  const { page, errores } = await abrirDeNuevo(context);
  await expect(page).toHaveURL(/\/mi-dia$/);
  await expect(page.locator(".paisaje-jornada")).toContainText("$21,400");
  await expect(page.getByText(/Sin conexión · /)).toBeVisible();
  // La franja se queda horas: no puede tapar el título ni el botón de regresar.
  await expect.poll(async () => {
    const franja = await page.getByText(/Sin conexión · /).boundingBox();
    const titulo = await page.getByRole("heading", { name: "Mi día" }).boundingBox();
    return Math.round(franja!.y) === 0 && titulo!.y >= franja!.y + franja!.height;
  }).toBe(true);
  if (process.env.SIN_CONEXION_CAPTURAS) await page.screenshot({ path: `${process.env.SIN_CONEXION_CAPTURAS}/dia-${info.project.name}.png` });

  await page.locator("[data-barra-abajo]").getByRole("link", { name: "Horarios" }).click();
  await expect(page).toHaveURL(/\/horarios$/);
  await expect(page.getByText(/11:45/).first()).toBeVisible();
  if (process.env.SIN_CONEXION_CAPTURAS) await page.screenshot({ path: `${process.env.SIN_CONEXION_CAPTURAS}/horarios-${info.project.name}.png` });
  await page.locator("[data-barra-abajo]").getByRole("link", { name: "Más" }).click();
  await expect(page).toHaveURL(/\/todo$/);
  await page.getByRole("link", { name: "Beneficios" }).first().click();
  await expect(page).toHaveURL(/\/beneficios$/);
  await expect(page.getByRole("img", { name: "BenefitHub" })).toBeVisible();
  await expect(page.getByText("Algo salió mal")).toHaveCount(0);

  // Lo que no se guarda lo dice claro, en vez de enseñar el error del navegador.
  await page.goto(`${tienda.url}/suscripcion`);
  await expect(page.getByText("Esta pantalla necesita internet")).toBeVisible();
  await page.getByRole("link", { name: "Ir al inicio" }).click();
  await expect(page.locator(".paisaje-jornada")).toBeVisible();
  expect(errores).toEqual([]);

  // Vuelve la señal: datos nuevos y se quita el aviso.
  await red(context, true);
  tienda.venta = 25_000;
  await page.reload();
  await expect(page.locator(".paisaje-jornada")).toContainText("$25,000");
  await expect(page.getByText(/Sin conexión · /)).toHaveCount(0);
});

test("una versión nueva reemplaza a la anterior completa, sin pantalla en blanco", async ({ context }) => {
  test.setTimeout(120_000);
  await (await conSenal(context, build)).close();

  // La publicación se queda a medias: sigue abriendo la versión que sí está entera.
  tienda.version = 2;
  tienda.rota = true;
  const media = await abrirDeNuevo(context);
  await expect(media.page.locator(".paisaje-jornada")).toBeVisible();
  await media.page.waitForTimeout(9000);
  expect(await guardadas(media.page)).toEqual([`clarvex-pantallas-${build}`]);
  await media.page.close();
  await red(context, false);
  const sinRed = await abrirDeNuevo(context);
  await expect(sinRed.page.locator(".paisaje-jornada")).toBeVisible();
  expect(sinRed.errores).toEqual([]);
  await sinRed.page.close();

  // Ya completa: la anterior se borra y la nueva abre sin señal.
  await red(context, true);
  tienda.rota = false;
  const completa = await conSenal(context, buildNuevo);
  await expect.poll(() => tienda.pedidas.some((url) => url.startsWith("/api/schedules?")), { timeout: 30_000 }).toBe(true);
  await completa.close();
  await red(context, false);
  const nueva = await abrirDeNuevo(context, "/horarios");
  await expect(nueva.page.getByText(/11:45/).first()).toBeVisible();
  expect(await nueva.page.content()).toContain(buildNuevo);
  expect(nueva.errores).toEqual([]);
});

test("al caducar la sesión se borra del teléfono todo lo de esa persona", async ({ context }) => {
  test.setTimeout(90_000);
  const page = await conSenal(context, build);
  await descargado(page);
  tienda.sesion = false;
  await page.reload();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => /sesion-v1|my-day|app-data|al-dia/.test(k)))).toEqual([]);
  await expect.poll(() => consultas(page)).toEqual([]);
  expect(await page.evaluate(() => caches.has("clarvex-fotos-v1"))).toBe(false);
});

test("recibos, venta por día, histórico y caras del equipo salen sin señal, sin haberlos abierto antes", async ({ context }, info) => {
  test.setTimeout(120_000);
  tienda.mesCaido = MESES[2].start;
  const primera = await conSenal(context, build);
  await expect.poll(() => tienda.pedidas.some((url) => url.endsWith(MESES[2].start)), { timeout: 40_000 }).toBe(true);
  await primera.close();
  await red(context, false);

  const { page, errores } = await abrirDeNuevo(context, "/kpis");
  const foto = async (nombre: string) => {
    if (process.env.SIN_CONEXION_CAPTURAS) await page.screenshot({ path: `${process.env.SIN_CONEXION_CAPTURAS}/${nombre}-${info.project.name}.png` });
  };
  await page.getByRole("tab", { name: "Recibo" }).click();
  await expect(page.getByRole("heading", { name: MESES[0].label })).toBeVisible();
  await expect(page.getByRole("heading", { name: MESES[1].label })).toBeVisible();
  // El que no se pudo bajar se dice: nunca se hace pasar por «no hay».
  await expect(page.getByText("No se pudo cargar un mes")).toBeVisible();
  await expect(page.getByText("Sin recibos")).toHaveCount(0);
  await foto("recibo");
  await page.getByRole("tab", { name: "Por día" }).click();
  await expect(page.getByText(/7,654/).first()).toBeVisible();
  await page.getByRole("tab", { name: "Histórico" }).click();
  await expect(page.getByText("1 semanas")).toBeVisible();

  await page.goto(`${tienda.url}/kudos`);
  await page.getByText("Elige un integrante…").click();
  await expect.poll(() => page.getByRole("img", { name: "Dana Ruiz" }).last().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await foto("fotos");
  expect(errores).toEqual([]);

  // Vuelve la señal: el mes que faltaba aparece solo.
  await page.goto(`${tienda.url}/kpis`);
  await page.getByRole("tab", { name: "Recibo" }).click();
  await expect(page.getByText("No se pudo cargar un mes")).toBeVisible();
  tienda.mesCaido = null;
  await red(context, true);
  // Aquí el navegador siempre creyó que había red, así que no avisa que volvió: basta un toque.
  await expect(async () => {
    // Un recibo y no el título: la franja verde «Conexión restablecida» lo tapa un momento.
    await page.getByRole("heading", { name: MESES[0].label }).click({ timeout: 1500 });
    await expect(page.getByRole("heading", { name: MESES[2].label })).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByText(/Sin conexión · /)).toHaveCount(0);
});

test("sin copia, una pantalla dice que no pudo cargar y la foto deja las iniciales", async ({ context }) => {
  test.setTimeout(90_000);
  const primera = await conSenal(context, build);
  await descargado(primera);
  await expect.poll(() => primera.evaluate(() => caches.has("clarvex-fotos-v1")), { timeout: 20_000 }).toBe(true);
  await primera.close();
  await red(context, false);
  const page = await context.newPage();
  await page.goto(`${tienda.url}/login`);
  await page.evaluate(async () => { await caches.delete("clarvex-datos-v1"); await caches.delete("clarvex-fotos-v1"); });
  for (const [ruta, que] of [["/kudos", "los reconocimientos"], ["/faltantes", "los reportes"], ["/solicitudes", "tus solicitudes y tus horas"], ["/encuestas", "las encuestas"], ["/uniformes", "los uniformes"], ["/asistencia", "la asistencia de este mes"]]) {
    await page.goto(`${tienda.url}${ruta}`);
    await expect(page.getByText(`No se pudo cargar ${que}`)).toBeVisible({ timeout: 10_000 });
  }
  await page.goto(`${tienda.url}/kudos`);
  await page.getByText("Elige un integrante…").click();
  await expect(page.getByText("DA", { exact: true }).last()).toBeVisible();
  await expect(page.getByRole("img", { name: "Dana Ruiz" })).toHaveCount(0);
});

test("lo que se baja por adelantado es exactamente lo que piden las pantallas", async ({ context }) => {
  test.setTimeout(90_000);
  const page = await conSenal(context, build);
  await descargado(page);
  const adelantadas = new Set(tienda.pedidas);
  const faltan: string[] = [];
  for (const [ruta, consulta] of [
    ["/kpis", "/api/kpis?"], ["/horarios", "/api/schedules?"], ["/beneficios", "/api/beneficios"],
    ["/uniformes", "/api/uniforms"], ["/asistencia", "/api/attendance?"], ["/notificaciones", "/api/notifications"]
  ]) {
    tienda.pedidas = [];
    await page.goto(`${tienda.url}${ruta}`);
    await expect.poll(() => tienda.pedidas.some((url) => url.startsWith(consulta)), { message: `${ruta} no pidió ${consulta}` }).toBe(true);
    faltan.push(...tienda.pedidas.filter((url) => url.startsWith(consulta) && !adelantadas.has(url)));
  }
  expect(faltan).toEqual([]);
});

test("los marbetes se cuentan sin señal, siguen ahí al cerrar la app y se entregan una sola vez", async ({ context }, info) => {
  test.setTimeout(120_000);
  const captura = async (page: Page, nombre: string) => {
    if (process.env.SIN_CONEXION_CAPTURAS) await page.screenshot({ path: `${process.env.SIN_CONEXION_CAPTURAS}/${nombre}-${info.project.name}.png` });
  };
  const primera = await conSenal(context, build);
  await descargado(primera);
  await primera.close();
  await red(context, false);

  // Conteo físico: se abre desde la lista, sin haberlo visitado antes.
  const { page, errores } = await abrirDeNuevo(context, "/conteos");
  await page.locator('a[href="/conteos/conteo1"]').first().click();
  await page.getByRole("button", { name: /41/ }).first().click();
  await page.locator("input[inputmode=numeric]").first().fill("12");
  await page.getByRole("button", { name: /Guardar/ }).click();
  await expect(page.getByText("Sin conexión · 1 por enviar")).toBeVisible();
  await expect(page.locator("input[inputmode=numeric]")).toHaveCount(0);
  await captura(page, "fisico");

  // Dama: lo guardado es de ayer; hoy sale en blanco y con «antes 30».
  await page.goto(`${tienda.url}/conteos/dama`);
  await expect(page.getByText("antes 30 · hoy —")).toBeVisible();
  await page.getByText("Etiqueta 9").click();
  await page.locator("#daily-pieces").fill("31");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("antes 30 · hoy 31")).toBeVisible();
  await expect(page.getByText("Por enviar", { exact: true })).toBeVisible();
  await expect(page.locator("#daily-pieces")).toHaveCount(0);
  await captura(page, "dama");
  await page.close();

  // La app se cerró sin haber mandado nada: lo contado sigue ahí.
  const otra = await abrirDeNuevo(context, "/conteos/dama");
  await expect(otra.page.getByText("antes 30 · hoy 31")).toBeVisible();
  expect(tienda.entregas).toEqual([]);

  await red(context, true);
  await expect.poll(() => tienda.entregas.length, { timeout: 15_000 }).toBe(2);
  await expect(otra.page.getByText("Por enviar", { exact: true })).toHaveCount(0);
  expect(tienda.entregas.map((e) => e.datos)).toMatchObject([
    { tipo: "fisico", countId: "conteo1", tagId: "t1", slot: 1, pieces: 12, intencion: "nuevo", userId: usuario.id },
    { tipo: "diario", section: "DAMA", date: hoy(), number: 9, slot: 1, pieces: 31, intencion: "nuevo", userId: usuario.id }
  ]);
  expect(new Set(tienda.entregas.map((e) => e.clave)).size).toBe(2);
  expect([...errores, ...otra.errores]).toEqual([]);
});

test("si el servidor rechaza un marbete, las piezas no se pierden de vista", async ({ context }) => {
  test.setTimeout(90_000);
  tienda.rechazo = "El conteo se cerró antes de que esto llegara.";
  const primera = await conSenal(context, build);
  await descargado(primera);
  await red(context, false);
  await primera.goto(`${tienda.url}/conteos/conteo1`);
  await primera.getByRole("button", { name: /42/ }).first().click();
  await primera.locator("input[inputmode=numeric]").first().fill("8");
  await primera.getByRole("button", { name: /Guardar/ }).click();
  await red(context, true);
  await primera.getByText(/Mis envíos · 1 con error/).click();
  await expect(primera.getByText(/Marbete 42: 8 pzas/)).toBeVisible();
  await expect(primera.getByText(tienda.rechazo)).toBeVisible();
});

test("«Enterado» y un reconocimiento sin señal: siguen puestos al reabrir y llegan una sola vez", async ({ context }, info) => {
  test.setTimeout(120_000);
  const primera = await conSenal(context, build);
  await descargado(primera);
  await expect.poll(() => tienda.pedidas.some((ruta) => ruta.includes("scope=users"))).toBe(true);
  await primera.close();
  await red(context, false);

  const { page, errores } = await abrirDeNuevo(context);
  await page.getByRole("button", { name: /Rebaja de invierno/ }).click();
  await page.getByRole("button", { name: "Enterado", exact: true }).click();
  await expect(page.getByText("Enterado (por enviar)")).toBeVisible();
  await expect(page.getByText("Sin conexión · 1 por enviar")).toBeVisible();
  if (process.env.SIN_CONEXION_CAPTURAS) await page.screenshot({ path: `${process.env.SIN_CONEXION_CAPTURAS}/enterado-${info.project.name}.png` });

  await page.goto(`${tienda.url}/kudos`);
  await page.getByText("Elige un integrante…").click();
  await page.getByText("Dana Ruiz").last().click();
  await page.getByRole("button", { name: "Enviar reconocimiento" }).click();
  await expect(page.getByText(/Guardado en tu teléfono/)).toBeVisible();
  await page.close();

  const otra = await abrirDeNuevo(context);
  await expect(otra.page.getByText("Enterado (por enviar)")).toBeVisible();
  expect(tienda.entregas).toEqual([]);
  await red(context, true);
  await expect.poll(() => tienda.entregas.length, { timeout: 15_000 }).toBe(2);
  expect(tienda.entregas).toMatchObject([
    { ruta: "/api/announcements/promo1/read", de: usuario.id, datos: { read: true } },
    { ruta: "/api/kudos", de: usuario.id, datos: { toUserId: "demo-2" } }
  ]);
  await expect(otra.page.getByText(/por enviar/)).toHaveCount(0);
  expect([...errores, ...otra.errores]).toEqual([]);
});

test("gerencia cierra un pendiente sin señal, y si alguien se adelantó se le dice", async ({ context }, info) => {
  test.setTimeout(120_000);
  tienda.puesto = "GERENTE";
  tienda.rechazo = "Alguien lo cambió antes. Revísalo y vuelve a intentarlo.";
  const token = await new SignJWT({ ...usuario, role: "GERENTE", userId: usuario.id, storeId: "s", sessionVersion: 0 })
    .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET ?? "playwright-secret-de-32-caracteres-min"));
  await context.addCookies([{ name: "clarvex.session", value: token, url: tienda.url }]);
  const primera = await conSenal(context, build);
  await expect.poll(() => tienda.pedidas.some((ruta) => ruta.includes("scope=pendings")), { timeout: 20_000 }).toBe(true);
  await descargado(primera);
  await primera.close();
  await red(context, false);

  const { page } = await abrirDeNuevo(context, "/pendientes");
  const cerrado = (en: Page) => en.getByRole("group", { name: "Estado del pendiente" }).first().getByRole("button").last();
  await expect(page.getByText("Contar bodega").first()).toBeVisible();
  await cerrado(page).click();
  await expect(cerrado(page)).toHaveAttribute("aria-pressed", "true");
  if (process.env.SIN_CONEXION_CAPTURAS) await page.screenshot({ path: `${process.env.SIN_CONEXION_CAPTURAS}/pendiente-${info.project.name}.png` });
  await page.close();
  const otra = await abrirDeNuevo(context, "/pendientes");
  await expect(cerrado(otra.page)).toHaveAttribute("aria-pressed", "true");

  await red(context, true);
  await otra.page.getByText(/Mis envíos · 1 con error/).click();
  await expect(otra.page.getByText(/Cerrar: Contar bodega/)).toBeVisible();
  await expect(otra.page.getByText(tienda.rechazo)).toBeVisible();
  expect(tienda.entregas[0].ruta).toBe("/api/pendings/p1/estado?antes=PENDIENTE&ahora=COMPLETADO");
});
