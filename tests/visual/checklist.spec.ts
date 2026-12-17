import { SignJWT } from "jose";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

// La pantalla se recarga si la fecha ya no es la de hoy: escrita a mano, la prueba caduca.
const hoy = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Monterrey" });

const punto = (key: string, section: string, kind: string, hecho = false) => ({
  key, section, kind, label: `Punto ${key}`, completed: kind === "check" && hecho, note: null, evidenceUrl: null,
  completedAt: null, completedBy: null,
  scans: kind === "scan" && hecho ? [{ id: "p1", url: "/icon-192.png", fileName: null, createdAt: "2026-12-16T16:00:00Z" }] : []
});

for (const apk of [true, false]) {
  test(`${apk ? "APK" : "PWA"}: el checklist es el mismo y se puede completar`, async ({ page, context, baseURL }) => {
    const token = await new SignJWT({ userId: "u", storeId: "s", role: "GERENTE", name: "Alex", employeeNumber: "1", sessionVersion: 0 })
      .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET ?? "playwright-secret-de-32-caracteres-min"));
    await context.addCookies([{ name: "clarvex.session", value: token, url: baseURL! }]);
    await page.addInitScript(enApk => {
      sessionStorage.setItem("clarvex-splash", "1");
      if (enApk) Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " ClarvexApp/test" });
    }, apk);
    // Apertura ya completa: el siguiente punto está en el cierre.
    const items = [punto("A", "APERTURA", "check", true), punto("B", "CIERRE", "scan", true), punto("C", "CIERRE", "check")];
    const enviado: unknown[] = [];
    await page.route("**/api/**", async route => {
      const ruta = new URL(route.request().url()).pathname;
      if (ruta === "/api/auth/session") return route.fulfill({ json: { user: { id: "u", name: "Alex", role: "GERENTE", employeeNumber: "1", avatar: "A" } } });
      if (ruta === "/api/legal/accept") return route.fulfill({ json: { accepted: true } });
      if (ruta === "/api/checklist") {
        if (route.request().method() === "POST") { enviado.push(route.request().postDataJSON()); items[2].completed = true; }
        return route.fulfill({ json: { date: hoy(), items } });
      }
      return route.fulfill({ status: 404, json: { error: "sin datos" } });
    });
    await page.goto("/checklist");
    const cierre = page.getByRole("region", { name: /Cierre/ });
    await expect(page.getByRole("region", { name: /Apertura/ })).toContainText("Completo");
    await expect(cierre).toContainText("1 de 2");
    // El documento ya tiene páginas, pero su PDF todavía se puede enviar.
    await expect(cierre.getByRole("button", { name: "Enviar PDF" })).toBeVisible();
    // Un punto hecho no se deshace con un toque en su círculo.
    await page.getByRole("button", { name: "Ver: Punto A" }).click();
    expect(enviado).toEqual([]);
    await page.getByRole("button", { name: "Ver: Punto A" }).click();
    await cierre.getByRole("button", { name: "Completar", exact: true }).click();
    await expect(cierre).toContainText("Completo");
    expect(enviado).toMatchObject([{ itemKey: "C", completed: true }]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
