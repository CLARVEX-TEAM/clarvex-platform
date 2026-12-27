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

class Tienda {
  red = true;
  version: 1 | 2 = 1;
  /** Un archivo de la versión nueva que nunca baja completo. */
  rota = false;
  sesion = true;
  venta = 21_400;
  /** Todo lo que se le ha preguntado al servidor, con sus parámetros. */
  pedidas: string[] = [];
  /** Marbetes que llegaron por la cola, ya sin el sobre del formulario. */
  entregas: Array<{ clave: string; datos: Record<string, unknown> }> = [];
  /** Lo que contesta el servidor a esas entregas. */
  rechazo: string | null = null;
  servidor!: Server;
  url = "";

  async abrir(destino: string) {
    const real = new URL(destino);
    this.servidor = createServer((req, res) => {
      if (!this.red) return void req.socket.destroy();
      const ruta = new URL(req.url!, "http://x").pathname;
      if (ruta.startsWith("/api/") && req.method === "GET") this.pedidas.push(req.url!);
      if (ruta === "/api/conteos/sin-senal") {
        const partes: Buffer[] = [];
        req.on("data", (p: Buffer) => partes.push(p));
        req.on("end", () => {
          const datos = /name="datos"\r\n\r\n(.*)\r\n/.exec(Buffer.concat(partes).toString("utf8"))![1];
          this.entregas.push({ clave: String(req.headers["idempotency-key"]), datos: JSON.parse(datos) as Record<string, unknown> });
          res.writeHead(this.rechazo ? 409 : 200, { "Content-Type": "application/json" }).end(JSON.stringify(this.rechazo ? { error: this.rechazo } : { ok: true }));
        });
        return;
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
    if (ruta === "/api/auth/session") return json({ user: usuario });
    if (ruta === "/api/legal/accept") return json({ accepted: true });
    if (ruta === "/api/version") return json({ buildId: this.version === 2 ? buildNuevo : build });
    if (ruta === "/api/mi-dia") return json(jornada(this.venta));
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
    if (ruta === "/api/beneficios") return json({ hoy: hoy(), portal: "https://example.com", axo: [], destacados: [], resto: [], categorias: [] });
    if (ruta === "/api/uniforms") return json({ uniforms: [], variant: null });
    if (ruta === "/api/notifications") return json({ notifications: [] });
    return json({}, ruta === "/api/app-data" ? 200 : 404);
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
  const token = await new SignJWT({ ...usuario, userId: usuario.id, storeId: "s", sessionVersion: 0 })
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
  await expect.poll(() => consultas(primera), { timeout: 20_000 }).toContain("/api/notifications");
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
  await (await conSenal(context, buildNuevo)).close();
  await red(context, false);
  const nueva = await abrirDeNuevo(context, "/horarios");
  await expect(nueva.page.getByText(/11:45/).first()).toBeVisible();
  expect(await nueva.page.content()).toContain(buildNuevo);
  expect(nueva.errores).toEqual([]);
});

test("al caducar la sesión se borra del teléfono todo lo de esa persona", async ({ context }) => {
  test.setTimeout(90_000);
  const page = await conSenal(context, build);
  await expect.poll(() => consultas(page), { timeout: 20_000 }).toContain("/api/notifications");
  tienda.sesion = false;
  await page.reload();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => /sesion-v1|my-day|app-data|al-dia/.test(k)))).toEqual([]);
  await expect.poll(() => consultas(page)).toEqual([]);
});

test("lo que se baja por adelantado es exactamente lo que piden las pantallas", async ({ context }) => {
  test.setTimeout(90_000);
  const page = await conSenal(context, build);
  await expect.poll(() => consultas(page), { timeout: 20_000 }).toContain("/api/notifications");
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
  await expect.poll(() => consultas(primera), { timeout: 20_000 }).toContain("/api/notifications");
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
  await expect.poll(() => consultas(primera), { timeout: 20_000 }).toContain("/api/notifications");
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
