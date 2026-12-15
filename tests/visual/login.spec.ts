import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("clarvex-sw-refreshed", "1");
    document.addEventListener("animationstart", event => {
      if (event.target instanceof Element && event.target.closest("[data-welcome] [data-playing]")) {
        document.documentElement.dataset.introSeen = "1";
      }
    });
  });
});

test("la cabecera se anima una sola vez por sesión", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("data-intro-seen", "1");
  await expect(page.getByLabel("Número de empleado")).toBeEditable();
  await page.reload();
  await expect(page.getByLabel("Número de empleado")).toBeEditable();
  await expect(page.locator("[data-playing]")).toHaveCount(0);
  expect(await page.locator("html").getAttribute("data-intro-seen")).toBeNull();
});

test("el acceso usa la cabecera del tema aun sin animaciones", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await expect(page.getByLabel("Número de empleado")).toBeEditable();
  const art = page.locator("main [data-welcome] > div:first-child");
  await expect(art).toHaveCSS("pointer-events", "none");
  const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  await expect(art.locator("svg:visible")).toHaveAttribute("viewBox", dark ? "-120 -120 240 240" : "0 0 512 512");
  expect(await art.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

for (const native of [false, true]) {
  test((native ? "APK" : "PWA") + " conserva el teclado, el saludo y la recuperación", async ({ page }) => {
    if (native) {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " ClarvexApp/test" });
      });
    }
    await page.route("**/api/auth/employee-login", async route => {
      await route.fulfill({ json: {
        user: { name: "Alex", employeeNumber: "00128", avatar: "A", biometricEnabled: true },
        requiresPinSetup: false
      } });
    });
    await page.goto("/login");
    await page.getByLabel("Número de empleado").fill("00128");
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByRole("heading", { name: "Hola, Alex" })).toBeVisible();
    await expect(page.getByRole("button", { name: /biométrica/ })).toBeVisible();
    await page.getByRole("button", { name: "Entrar con PIN" }).click();
    await expect(page.getByRole("link", { name: /Olvidaste/ })).toHaveAttribute("href", "/recuperar");
    if (native) {
      await page.getByRole("button", { name: "2", exact: true }).click();
      await expect(page.getByRole("status", { name: "1 de 4 dígitos" })).toBeVisible();
      await expect(page.getByTestId("pin-input")).toHaveCount(0);
    } else {
      await expect(page.getByTestId("pin-input")).toHaveAttribute("type", "password");
      await expect(page.getByRole("button", { name: "2", exact: true })).toHaveCount(0);
    }
    await page.getByRole("button", { name: /Volver/ }).click();
    await page.getByRole("button", { name: "Cambiar de empleado" }).click();
    await expect(page.getByLabel("Número de empleado")).toHaveValue("00128");
  });
}
