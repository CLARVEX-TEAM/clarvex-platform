import { expect, test } from "@playwright/test";
import { SignJWT } from "jose";

test.use({ serviceWorkers: "block" });

const usuario = { id: "demo", name: "Alex Rivera", role: "ASESOR", employeeNumber: "1", avatar: "A" };
const jornada = {
  date: "2026-12-27", user: usuario, store: { name: "Centro" },
  device: { installationId: "demo", profile: "PERSONAL", appVersion: "1.11" },
  shift: { status: "WORKING", start: "10:30", end: "21:00", zone: null, summary: "10:30–21:00" },
  performance: { captured: true, sales: 21400, goal: 26800, progress: 80, transactions: 9, pieces: 17 },
  pendings: [], corrections: [], counts: { openPendings: 0, unreadAnnouncements: 2, unreadNotifications: 0, pendingCorrections: 0 },
  announcements: [{ id: "p1", title: "Fin de temporada: hasta 60 %", body: "x", date: "2026-12-26T18:00:00Z", read: false }],
  promociones: [
    { id: "p1", title: "Fin de temporada: hasta 60 %", body: "Vigencia del 26 de diciembre al 5 de enero\n\n60% SPRING26\n40% BASICOS\nNo participa: relojes y fragancias", date: "2026-12-26T18:00:00Z", read: false, vence: "2027-01-05" },
    { id: "p2", title: "10% adicional para empleados", body: "Usen el cupón de siempre.", date: "2026-12-24T18:00:00Z", read: true, vence: "2026-12-31" }
  ],
  manana: {
    diaSemana: 1, turno: { status: "WORKING", start: "10:30", end: "21:00" }, uniforme: { top: "Camisa blanca", bottom: "Mezclilla" },
    siguientes: [{ fecha: "2026-12-29", turno: { status: "OFF", start: null, end: null } }, { fecha: "2026-12-30", turno: null }]
  },
  attendance: null, uniform: null, plan: null,
  capabilities: { hasSalesTarget: true, canCorrectAttendance: false, canReviewCorrections: false, canOpenChecklist: false, canManageDevices: false }
};
const mes = {
  alcance: "propio", etiqueta: "Diciembre 2026", cierra: "2027-01-02", venta: 412300, meta: 560000,
  comision: { monto: 6308.19, porcentaje: 1.53, siguiente: { venta: 74656.52, monto: 9300.87 } }
};

for (const apk of [false, true]) {
  const tipo = apk ? "APK" : "PWA";
  test(tipo + " abre directo Mi día y enseña el mes, las promociones y los próximos turnos", async ({ page, context, baseURL }, info) => {
    const token = await new SignJWT({ ...usuario, userId: usuario.id, storeId: "s", sessionVersion: 0 })
      .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET ?? "playwright-secret-de-32-caracteres-min"));
    await context.addCookies([
      { name: "clarvex.session", value: token, url: baseURL! },
      // La que deja la PWA instalada la primera vez que se abre.
      { name: "clarvex_instalada", value: "1", url: baseURL! }
    ]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.setFixedTime(new Date("2026-12-27T20:00:00Z"));
    await page.addInitScript(({ apk }) => {
      sessionStorage.setItem("clarvex-splash", "1");
      localStorage.setItem("clarvex-whatsnew-2026-08-captura-propia", "1");
      if (apk) {
        Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " ClarvexApp/test" });
        // La identidad que da Android: sin ella la app solo enseña su copia guardada.
        const identidad = { installationId: "demo", publicKey: "x", appBuild: 13, appVersion: "1.11", capabilities: [] };
        Object.assign(window, { Capacitor: {
          isNativePlatform: () => true, getPlatform: () => "android",
          isPluginAvailable: (nombre: string) => nombre === "DispositivoClarvex",
          registerPlugin: () => ({ identidad: async () => identidad, firmar: async () => ({ installationId: "demo", signature: "x" }), diagnostico: async () => ({}) })
        } });
      }
    }, { apk });
    const leidos: string[] = [];
    let fallar = true;
    await page.route("**/api/**", route => {
      const ruta = new URL(route.request().url()).pathname;
      if (ruta === "/api/auth/session") return route.fulfill({ json: { user: usuario } });
      if (ruta === "/api/legal/accept") return route.fulfill({ json: { accepted: true } });
      if (ruta === "/api/app/native/challenge") return route.fulfill({ json: { challengeId: "c", nonce: "n", expiresAt: "2026-12-28T00:00:00Z", payload: "p" } });
      if (ruta === "/api/app/native/register") return route.fulfill({ json: { device: { id: "d", installationId: "demo", profile: "PERSONAL", status: "ACTIVE", appBuild: 13, appVersion: "1.11" } } });
      if (ruta === (apk ? "/api/app/native/my-day" : "/api/mi-dia")) return route.fulfill({ json: jornada });
      if (ruta === "/api/mi-dia/mes") return route.fulfill({ json: { mes } });
      if (/^\/api\/announcements\/.+\/read$/.test(ruta)) {
        if (fallar) { fallar = false; return route.fulfill({ status: 500, json: {} }); }
        leidos.push(ruta);
        return route.fulfill({ json: { ok: true } });
      }
      return route.fulfill({ status: 404, json: {} });
    });
    const visitadas: string[] = [];
    page.on("framenavigated", (marco) => { if (marco === page.mainFrame()) visitadas.push(new URL(marco.url()).pathname); });

    await page.goto("/");
    await expect(page.locator(".paisaje-jornada")).toBeVisible();
    // Una sola pantalla: ni la raíz ni la portada web llegan a cargarse.
    expect([...new Set(visitadas)]).toEqual(["/mi-dia"]);

    const tarjeta = page.getByRole("link", { name: "Ver mi mes completo en KPIs" });
    await expect(tarjeta).toContainText("$412,300");
    await expect(tarjeta).toContainText("sube a $9,301");
    await expect(tarjeta).toHaveAttribute("href", "/kpis");
    // Una promoción con tarjeta no se repite como «Comunicado por leer».
    await expect(page.getByText("Fin de temporada: hasta 60 %")).toHaveCount(1);

    await expect(page.getByText("martes 29")).toBeVisible();
    await expect(page.getByText("Día de descanso")).toBeVisible();
    await expect(page.getByText("Sin horario todavía")).toBeVisible();

    const promo = page.getByRole("button", { name: /Fin de temporada/ });
    await expect(promo).toContainText("Hasta el 5 de enero");
    await expect(page.getByRole("button", { name: "Enterado", exact: true })).toHaveCount(0);
    if (process.env.MI_DIA_CAPTURAS) await page.screenshot({ path: `${process.env.MI_DIA_CAPTURAS}/dia-${tipo}-${info.project.name}.png`, fullPage: true });
    await promo.click();
    const enterado = page.getByRole("button", { name: "Enterado", exact: true });
    await enterado.click();
    await expect(page.getByText("No se guardó.")).toBeVisible();
    if (process.env.MI_DIA_CAPTURAS) await page.screenshot({ path: `${process.env.MI_DIA_CAPTURAS}/promo-${tipo}-${info.project.name}.png` });
    await enterado.click();
    await expect(promo).toContainText("Enterado · Hasta el 5 de enero");
    expect(leidos).toEqual(["/api/announcements/p1/read"]);

    await page.setViewportSize({ width: 320, height: 690 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (!apk) await expect(page.locator("[data-barra-abajo]").getByRole("link", { name: "Horarios" })).toHaveAttribute("href", "/horarios");
  });
}
