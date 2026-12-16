import { SignJWT } from "jose";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const completo = {
  anio: 2026, nombre: "Alex", desde: "2026-06-03", parcial: true,
  venta: { total: 1284530.4, dias: 148, piezas: 1312, tickets: 604 },
  comparacion: null,
  meses: [[5, 168200], [6, 190400], [7, 214800], [8, 176300], [9, 161900], [10, 248700], [11, 124230.4]].map(([mes, venta]) => ({ mes, venta })),
  mejorMes: { mes: 10, venta: 248700 }, mejorDia: { fecha: "2026-11-14", venta: 31450 },
  asistencia: { jornadas: 121, puntuales: 117, puntualidad: 96, racha: 43, desde: "2026-07-14" }, lugar: { puesto: 2, de: 3 },
  comision: { total: 22843.6, meses: [[5, 2573], [6, 3637], [7, 4919], [8, 3367], [9, 2477], [10, 5870.6]].map(([mes, monto]) => ({ mes, monto })), mejor: { mes: 10, monto: 5870.6 } }
};

for (const [caso, wrapped, total] of [["completo", completo, 8], ["con huecos", { ...completo, mejorMes: null, asistencia: null, lugar: null, comision: null }, 4]] as const) {
  test(`el Wrapped ${caso} se recorre de principio a fin`, async ({ page, context, baseURL }, info) => {
    test.setTimeout(60_000);
    const token = await new SignJWT({ userId: "u", storeId: "s", role: "ASESOR", name: "Alex", employeeNumber: "1", sessionVersion: 0 })
      .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET ?? "playwright-secret-de-32-caracteres-min"));
    await context.addCookies([{ name: "clarvex.session", value: token, url: baseURL! }]);
    await page.addInitScript(() => sessionStorage.setItem("clarvex-splash", "1"));
    await page.route("**/api/**", (route) => {
      const ruta = new URL(route.request().url()).pathname;
      if (ruta === "/api/auth/session") return route.fulfill({ json: { user: { id: "u", name: "Alex", role: "ASESOR", employeeNumber: "1", avatar: "A" } } });
      if (ruta === "/api/legal/accept") return route.fulfill({ json: { accepted: true } });
      if (ruta === "/api/wrapped") return route.fulfill({ json: { abierto: true, wrapped } });
      return route.fulfill({ status: 404, json: { error: "sin datos" } });
    });
    await page.goto("/wrapped");
    for (let n = 1; n <= total; n++) {
      await expect(page.getByRole("img", { name: `Pantalla ${n} de ${total}` })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight)).toBe(true);
      if (process.env.WRAPPED_CAPTURAS) {
        await page.waitForTimeout(2600);
        await page.screenshot({ path: `${process.env.WRAPPED_CAPTURAS}/${info.project.name}-${total}-${n}.png` });
      }
      if (n === 1) await page.getByRole("button", { name: "Empezar" }).click();
      else if (n < total) await page.touchscreen.tap(330, 300);
    }
    await expect(page.getByRole("button", { name: "Terminar" })).toBeVisible();
    await page.touchscreen.tap(40, 300);
    await expect(page.getByRole("img", { name: `Pantalla ${total - 1} de ${total}` })).toBeVisible();
    // Pausada no avanza; al reanudar, pasa sola a la siguiente.
    await page.getByRole("button", { name: "Pausar" }).click();
    await page.waitForTimeout(8500);
    await expect(page.getByRole("img", { name: `Pantalla ${total - 1} de ${total}` })).toBeVisible();
    await page.getByRole("button", { name: "Reanudar" }).click();
    await expect(page.getByRole("button", { name: "Terminar" })).toBeVisible({ timeout: 12_000 });
  });
}
