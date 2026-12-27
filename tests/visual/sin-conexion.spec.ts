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
  servidor!: Server;
  url = "";

  async abrir(destino: string) {
    const real = new URL(destino);
    this.servidor = createServer((req, res) => {
      if (!this.red) return void req.socket.destroy();
      const ruta = new URL(req.url!, "http://x").pathname;
      if (ruta.startsWith("/api/") && req.method === "GET") this.pedidas.push(req.url!);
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
    if (ruta === "/api/beneficios") return json({ beneficios: [] });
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
});
const consultas = (page: Page) => page.evaluate(async () => await caches.has("clarvex-datos-v1")
  ? (await (await caches.open("clarvex-datos-v1")).keys()).map((r) => new URL(r.url).pathname) : []);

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
  await expect(page.locator("header").first()).toBeVisible();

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
