import { expect, test } from "@playwright/test";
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
    // Solo el servidor local de las pruebas, con datos sintéticos.
    const token = await new SignJWT({ ...usuario, userId: usuario.id, storeId: "s", sessionVersion: 0 })
      .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET ?? "playwright-secret-de-32-caracteres-min"));
    await context.addCookies([{ name: "clarvex.session", value: token, url: baseURL! }]);
    await page.clock.setFixedTime(new Date("2026-12-24T19:00:00Z"));
    await page.addInitScript(({ apk, jornada }) => {
      sessionStorage.setItem("clarvex-splash", "1");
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
    await expect(page.getByText("¡Cumpliste tu meta de hoy!")).toHaveCount(0);
    await page.clock.setFixedTime(new Date("2027-01-06T06:00:00Z"));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.locator("[data-temporada]")).toHaveCount(0);
    await expect(page.locator("header h1").filter({ hasText: "Alex" })).toBeVisible();
  });
}
