import { expect, test, type BrowserContext } from "@playwright/test";
import { SignJWT } from "jose";

test.use({ serviceWorkers: "block" });

const usuario = { id: "demo", name: "Alex Rivera", role: "ASESOR", employeeNumber: "1", avatar: "A" };
const jornada = {
  date: "2026-12-24", user: usuario, store: { name: "Centro" },
  device: { installationId: "demo", profile: "PERSONAL", appVersion: "1.10" },
  shift: { status: "WORK", start: "10:00", end: "19:00", summary: "10:00 a 19:00" },
  performance: { captured: true, sales: 3200, goal: 3000, progress: 107, transactions: 4, pieces: 7 },
  pendings: [], corrections: [], announcements: [], counts: { openPendings: 0, unreadAnnouncements: 0 },
  attendance: null, uniform: null, plan: null, capabilities: { hasSalesTarget: true }
};

async function sesionLocal(context: BrowserContext, baseURL: string, persona = usuario) {
  // Solo el servidor local de las pruebas, con datos sintéticos.
  const token = await new SignJWT({ ...persona, userId: persona.id, storeId: "s", sessionVersion: 0 })
    .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET ?? "playwright-secret-de-32-caracteres-min"));
  await context.addCookies([{ name: "clarvex.session", value: token, url: baseURL }]);
}

for (const apk of [false, true]) {
  const tipo = apk ? "APK" : "PWA";
  test(tipo + " muestra la bienvenida sin bloquear el acceso y retira el tema en enero", async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (apk) await page.addInitScript(() => Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " ClarvexApp/test" }));
    await page.clock.setFixedTime(new Date("2026-12-24T19:00:00Z"));
    await page.addInitScript(() => sessionStorage.setItem("clarvex-sw-refreshed", "1"));
    await page.goto("/login");
    const escena = page.locator("[data-welcome] [data-temporada]");
    await expect(escena).toHaveAttribute("data-temporada", "navidad");
    await expect(escena).toHaveCSS("pointer-events", "none");
    await expect(escena).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(page.getByLabel("Número de empleado")).toBeEditable();
    expect(await escena.evaluate(e => e.getAnimations({ subtree: true }).length)).toBe(0);
    if (process.env.NAVIDAD_CAPTURAS) await page.screenshot({ path: process.env.NAVIDAD_CAPTURAS + "/acceso-" + tipo + "-" + info.project.name + ".png" });
    await page.clock.setFixedTime(new Date("2027-01-06T06:00:00Z"));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(escena).toHaveCount(0);
  });

  test(tipo + " saluda en Mi día sin celebrar una venta guardada sin conexión", async ({ page, context, baseURL }, info) => {
    await sesionLocal(context, baseURL!);
    await page.clock.setFixedTime(new Date("2026-12-24T19:00:00Z"));
    await page.addInitScript(({ apk, jornada }) => {
      sessionStorage.setItem("clarvex-splash", "1");
      localStorage.setItem("clarvex-santa-2026-12-24", "1");
      if (apk) {
        Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " ClarvexApp/test" });
        localStorage.setItem("clarvex-my-day-v1:demo", JSON.stringify(jornada));
      }
    }, { apk, jornada });
    await page.route("**/api/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/session") return route.fulfill({ json: { user: usuario } });
      if (path === "/api/legal/accept") return route.fulfill({ json: { accepted: true } });
      if (path === "/api/mi-dia") return route.fulfill({ json: jornada });
      return route.fulfill({ status: 404, json: {} });
    });
    await page.goto("/mi-dia");
    const banda = page.locator('[data-temporada="navidad"]');
    await expect(page.locator("html")).toHaveAttribute("data-noche-tienda", "");
    const hero = page.locator(".paisaje-jornada");
    await expect(hero).toBeVisible();
    expect(await hero.evaluate(el => getComputedStyle(el, "::after").backgroundImage)).toContain("villa.svg");
    await expect(banda).toContainText("¡Feliz Navidad, Alex!");
    await expect(banda.getByText("¡Cumpliste tu meta de hoy!")).toHaveCount(apk ? 0 : 1);
    await expect(page.getByText("Accesos rápidos").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.NAVIDAD_CAPTURAS) {
      await page.waitForTimeout(1300);
      await page.screenshot({ path: process.env.NAVIDAD_CAPTURAS + "/dia-" + tipo + "-" + info.project.name + ".png" });
    }
    await page.clock.setFixedTime(new Date("2027-01-01T10:00:00Z"));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByText(/Feliz Año Nuevo/)).toBeVisible();
    // Pasada la Navidad no queda ningún adorno navideño en la pantalla.
    await expect(page.locator("html")).toHaveAttribute("data-noche-tienda", "nuevo");
    expect(await page.evaluate(() => [...document.querySelectorAll("*")].flatMap(el => [null, "::before", "::after"].map(s => {
      const css = getComputedStyle(el, s);
      return s && css.content === "none" ? "" : css.backgroundImage;
    })).filter(f => /\/(serie|acebo|gorro|villa|cielo-navidad|tienda-navidad)\.svg/.test(f)))).toEqual([]);
    await expect(page.getByText("¡Cumpliste tu meta de hoy!")).toHaveCount(0);
    await page.clock.setFixedTime(new Date("2027-01-06T06:00:00Z"));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.locator("[data-temporada]")).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-noche-tienda");
    expect(await hero.evaluate(el => getComputedStyle(el, "::after").content)).toBe("none");
    await expect(page.locator("header h1").filter({ hasText: "Alex" })).toBeVisible();
  });

  test(tipo + " permite consultar horarios y pendientes con los adornos de diciembre", async ({ page, context, baseURL }, info) => {
    await sesionLocal(context, baseURL!);
    await page.clock.install({ time: new Date("2026-12-16T19:00:00Z") });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(apk => {
      localStorage.setItem("clarvex-whatsnew-2026-08-captura-propia", "1");
      sessionStorage.setItem("clarvex-splash", "1");
      if (apk) Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " ClarvexApp/test" });
    }, apk);
    const schedules = Array.from({ length: 7 }, (_, i) => ({
      userId: usuario.id, id: String(i), userName: usuario.name, userRole: usuario.role,
      date: "2026-12-" + (13 + i), status: i === 4 ? "OFF" : "WORKING",
      startTime: "10:00", endTime: "19:00", zone: "Piso de venta"
    }));
    await page.route("**/api/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/session") return route.fulfill({ json: { user: usuario } });
      if (path === "/api/legal/accept") return route.fulfill({ json: { accepted: true } });
      if (path === "/api/app-data") return route.fulfill({ json: { users: [usuario], pendings: [] } });
      if (path === "/api/schedules") return route.fulfill({ json: {
        weekStart: "2026-12-13", weekEnd: "2026-12-19", availableWeeks: ["2026-12-13"], schedules,
        companeros: [{ userId: "otra", userName: "Ana Pérez", date: "2026-12-16", startTime: "12:00", endTime: "20:00" }]
      } });
      return route.fulfill({ json: {} });
    });

    await page.goto("/horarios");
    await expect(page.getByText("Te toca con")).toBeVisible();
    const cabecera = page.locator(".app-header");
    const inicio = page.locator("nav a[data-inicio]");
    await expect(inicio).toBeVisible();
    expect(await inicio.evaluate(el => getComputedStyle(el, "::before").backgroundImage)).toContain("gorro.svg");
    expect(await cabecera.evaluate(el => {
      const css = getComputedStyle(el, "::after");
      return css.backgroundImage.includes("serie.svg") && css.pointerEvents === "none" && css.animationName === "none";
    })).toBe(true);
    const carpeta = process.env.NAVIDAD_CAPTURAS;
    if (carpeta) {
      await page.waitForTimeout(850);
      await page.screenshot({ path: carpeta + "/horarios-" + tipo + "-" + info.project.name + ".png", scale: "css" });
    }
    await page.setViewportSize({ width: 320, height: 690 });
    await page.getByRole("tab", { name: /Jueves 17/ }).click();
    await expect(page.getByRole("tab", { selected: true })).toHaveAccessibleName(/Jueves 17/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.goto("/pendientes");
    await expect(page.getByText("Sin pendientes", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Urgentes/ }).click();
    await page.getByRole("button", { name: "Todos", exact: true }).click();
    const icono = page.locator(".estado-vacio-icono");
    await expect(icono).toBeVisible();
    await expect(page.locator(".app-frame")).toHaveCSS("opacity", "1");
    await expect.poll(() => icono.evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(52);
    expect(await icono.evaluate(el => getComputedStyle(el, "::before").backgroundImage)).toContain("acebo.svg");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (carpeta) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(850);
      await page.screenshot({ path: carpeta + "/pendientes-" + tipo + "-" + info.project.name + ".png", scale: "css" });
    }
    await page.emulateMedia({ media: "print" });
    expect(await cabecera.evaluate(el => getComputedStyle(el, "::after").content)).toBe("none");
  });
}

test("Los temas del año cambian solos y cada uno trae únicamente sus dibujos", async ({ page, context, baseURL }) => {
  await sesionLocal(context, baseURL!);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const sinArchivo: string[] = [];
  page.on("response", r => { if (r.url().includes("/branding/") && r.status() >= 400) sinArchivo.push(r.url()); });
  await page.clock.setFixedTime(new Date("2027-02-10T18:00:00Z"));
  await page.addInitScript(() => sessionStorage.setItem("clarvex-splash", "1"));
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/session") return route.fulfill({ json: { user: usuario } });
    if (path === "/api/legal/accept") return route.fulfill({ json: { accepted: true } });
    if (path === "/api/mi-dia") return route.fulfill({ json: jornada });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/mi-dia");
  await expect(page.locator(".paisaje-jornada")).toBeVisible();
  const dibujos = () => page.evaluate(() => [...document.querySelectorAll("*")].flatMap(el => [null, "::before", "::after"].map(s => {
    const css = getComputedStyle(el, s);
    return s && css.content === "none" ? "" : css.backgroundImage;
  })).flatMap(f => [...f.matchAll(/\/branding\/([^"]+)/g)].map(m => m[1])));
  for (const [tema, dia] of [
    ["amor", "02-10"], ["primavera", "03-25"], ["mama", "05-10"], ["verano", "06-25"],
    ["clases", "08-20"], ["patria", "09-15"], ["muertos", "11-01"], ["buenfin", "11-12"]
  ]) {
    await page.clock.setFixedTime(new Date("2027-" + dia + "T18:00:00Z"));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.locator("html")).toHaveAttribute("data-noche-tienda", tema);
    // Con espera: el navegador enseña el fondo anterior un instante más.
    await expect.poll(async () => (await dibujos()).filter(f => !f.endsWith("-" + tema + ".svg")), tema).toEqual([]);
    expect(new Set(await dibujos()).size, tema).toBeGreaterThanOrEqual(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tema).toBe(true);
  }
  // Entre una temporada y otra, la app de siempre.
  await page.clock.setFixedTime(new Date("2027-10-10T18:00:00Z"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator("html")).not.toHaveAttribute("data-noche-tienda");
  await expect.poll(dibujos).toEqual([]);
  expect(sinArchivo).toEqual([]);
});

test("La serie del escritorio deja libres el título y las acciones", async ({ page, context, baseURL }, info) => {
  const gerente = { ...usuario, role: "GERENTE", storeName: "Centro" };
  await sesionLocal(context, baseURL!, gerente);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date("2026-12-16T19:00:00Z"));
  await page.addInitScript(() => {
    sessionStorage.setItem("desktop_unlocked", "true");
    sessionStorage.setItem("clarvex-splash", "1");
    localStorage.setItem("clarvex-whatsnew-2026-08-captura-propia", "1");
  });
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/session") return route.fulfill({ json: { user: gerente } });
    if (path === "/api/legal/accept") return route.fulfill({ json: { accepted: true } });
    return route.fulfill({ json: { notifications: [], unreadCount: 0 } });
  });
  await page.goto("/escritorio/notificaciones");
  const header = page.locator(".desk-cabecera");
  await expect(header).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-noche-tienda", "");
  expect(await header.evaluate(el => getComputedStyle(el, "::before").display)).toBe("block");
  await expect(header.getByRole("heading")).toContainText("Notificaciones");
  await header.getByRole("button", { name: "Cambiar a modo", exact: false }).click();
  if (process.env.NAVIDAD_CAPTURAS) {
    await page.waitForTimeout(900);
    await header.screenshot({ path: process.env.NAVIDAD_CAPTURAS + "/escritorio-" + info.project.name + ".png", scale: "css" });
  }
  await page.setViewportSize({ width: 1150, height: 800 });
  expect(await header.evaluate(el => getComputedStyle(el, "::before").display)).toBe("none");
});

test("Santa pasa una sola vez el 24, se quita con un toque y vuelve al tocar la tienda", async ({ page, context, baseURL }) => {
  await sesionLocal(context, baseURL!);
  await page.clock.setFixedTime(new Date("2026-12-24T19:00:00Z"));
  await page.addInitScript(() => {
    sessionStorage.setItem("clarvex-splash", "1");
    localStorage.setItem("clarvex-whatsnew-2026-08-captura-propia", "1");
  });
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/session") return route.fulfill({ json: { user: usuario } });
    if (path === "/api/legal/accept") return route.fulfill({ json: { accepted: true } });
    if (path === "/api/mi-dia") return route.fulfill({ json: jornada });
    return route.fulfill({ status: 404, json: {} });
  });
  const santa = page.locator("[data-noche-de-santa]");
  await page.goto("/mi-dia");
  await expect(santa).toBeVisible({ timeout: 15_000 });
  await santa.click({ position: { x: 40, y: 200 } });
  await expect(santa).toHaveCount(0);

  await page.reload();
  const llamar = page.getByRole("button", { name: "Ver pasar a Santa" });
  await expect(llamar).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(santa).toHaveCount(0);
  await llamar.click();
  await expect(santa).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(santa).toHaveCount(0);

  // Con «reducir movimiento» no sale nunca, y el 26 ya es Año Nuevo.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => localStorage.removeItem("clarvex-santa-2026-12-24"));
  await page.reload();
  await expect(page.locator('[data-temporada="navidad"]')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(santa).toHaveCount(0);
  await expect(llamar).toBeHidden();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-12-26T19:00:00Z"));
  await page.reload();
  await expect(page.locator('[data-temporada="cuenta"]')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(santa).toHaveCount(0);
  await expect(llamar).toHaveCount(0);
});

test("La nieve se junta sobre la barra sin estorbar los toques y luego se detiene", async ({ page, context, baseURL }) => {
  // Son dos minutos de reloj simulado, cuadro por cuadro.
  test.setTimeout(100_000);
  await sesionLocal(context, baseURL!);
  await page.clock.install({ time: new Date("2026-12-24T19:00:00Z") });
  await page.addInitScript(() => {
    sessionStorage.setItem("clarvex-splash", "1");
    localStorage.setItem("clarvex-whatsnew-2026-08-captura-propia", "1");
    localStorage.setItem("clarvex-santa-2026-12-24", "1");
  });
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/session") return route.fulfill({ json: { user: usuario } });
    if (path === "/api/legal/accept") return route.fulfill({ json: { accepted: true } });
    if (path === "/api/mi-dia") return route.fulfill({ json: jornada });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/mi-dia");
  const barra = page.locator("[data-barra-abajo]");
  const nieve = page.locator("[data-nevada]");
  await expect(barra).toBeVisible();
  await expect(nieve).toHaveCSS("pointer-events", "none");
  /** Alto de la nieve, en píxeles, justo encima del centro de la barra. */
  const alto = () => page.evaluate(() => {
    const lienzo = document.querySelector<HTMLCanvasElement>("[data-nevada]")!;
    const caja = document.querySelector("[data-barra-abajo]")!.getBoundingClientRect();
    const escala = lienzo.width / innerWidth;
    const x = Math.round((caja.left + caja.width / 2) * escala);
    let y = Math.round((caja.top - 1) * escala);
    const ctx = lienzo.getContext("2d")!;
    while (y > 0 && ctx.getImageData(x, y, 1, 1).data[3]! > 200) y--;
    return caja.top - y / escala;
  });
  await page.clock.runFor(60_000);
  const lleno = await alto();
  expect(lleno).toBeGreaterThan(4);
  expect(lleno).toBeLessThan(20);
  // Pasado el rato el lienzo queda quieto, con la nieve puesta.
  await page.clock.runFor(60_000);
  const foto = () => nieve.evaluate(el => (el as HTMLCanvasElement).toDataURL());
  const quieta = await foto();
  await page.clock.runFor(5_000);
  expect(await foto()).toBe(quieta);
  await barra.getByRole("link", { name: "Horarios" }).click();
  await expect(page).toHaveURL(/\/horarios$/);
});

test("Inocentes: la app se pone de cabeza una vez, un toque la endereza y solo pasa el 28", async ({ page, context, baseURL }, info) => {
  await sesionLocal(context, baseURL!);
  await page.clock.setFixedTime(new Date("2026-12-28T16:00:00Z"));
  await page.addInitScript(() => {
    sessionStorage.setItem("clarvex-splash", "1");
    localStorage.setItem("clarvex-whatsnew-2026-08-captura-propia", "1");
  });
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/session") return route.fulfill({ json: { user: usuario } });
    if (path === "/api/legal/accept") return route.fulfill({ json: { accepted: true } });
    if (path === "/api/mi-dia") return route.fulfill({ json: { ...jornada, date: "2026-12-28" } });
    return route.fulfill({ status: 404, json: {} });
  });
  const carpeta = process.env.NAVIDAD_CAPTURAS;
  const foto = async (nombre: string) => { if (carpeta) await page.screenshot({ path: `${carpeta}/inocentes-${nombre}-${info.project.name}.png` }); };
  const giro = () => page.evaluate(() => document.getAnimations().filter(a => (a.effect as KeyframeEffect).pseudoElement === "::view-transition-group(root)" && a.playState === "running").length);
  const aviso = page.locator("[data-inocentes]");

  // Se deja correr entera: gira, espera de cabeza y vuelve sola.
  await page.goto("/mi-dia");
  await expect.poll(giro, { timeout: 15_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  await foto("cabeza");
  await expect(aviso).toBeVisible({ timeout: 8000 });
  await expect(aviso).toContainText("¡Inocente palomita, Alex!");
  await page.waitForTimeout(500);
  await foto("aviso");

  // «Otra vez» la repite, y un toque la endereza sin esperar.
  await aviso.getByRole("button", { name: "Voltear otra vez" }).click();
  await expect.poll(giro).toBeGreaterThan(0);
  const antes = Date.now();
  await page.mouse.click(200, 400);
  await expect(aviso).toBeVisible();
  expect(Date.now() - antes).toBeLessThan(2000);
  await aviso.getByRole("button", { name: "Jaja, seguir" }).click();
  await expect(aviso).toHaveCount(0);
  await page.locator("[data-barra-abajo]").getByRole("link", { name: "Horarios" }).click();
  await expect(page).toHaveURL(/\/horarios$/);

  const nada = async () => {
    await page.goto("/mi-dia");
    await expect(page.locator("[data-temporada]").first()).toBeVisible();
    await page.waitForTimeout(2500);
    expect(await giro()).toBe(0);
    await expect(aviso).toHaveCount(0);
  };
  await nada(); // Ya la vio.
  await page.evaluate(() => localStorage.removeItem("clarvex-inocentes-2026-12-28"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await nada();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-12-29T06:00:00Z")); // Medianoche en Monterrey.
  await nada();
});
