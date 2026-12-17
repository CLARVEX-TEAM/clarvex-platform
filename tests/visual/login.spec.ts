import { MARCA, LETRAS } from "../../lib/marca";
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
  const order = await page.locator("[data-welcome] svg[aria-label=Clarvex] path").evaluateAll(paths =>
    paths.map(path => path.getAnimations()[0]?.effect?.getTiming().delay)
  );
  expect(order).toEqual([0, 90, 180, 270, 360, 450, 540]);
  await page.reload();
  await expect(page.getByLabel("Número de empleado")).toBeEditable();
  await expect(page.locator("[data-playing]")).toHaveCount(0);
  expect(await page.locator("html").getAttribute("data-intro-seen")).toBeNull();
});

test("el acceso usa la cabecera del tema aun sin animaciones", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-30T18:00:00Z"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await expect(page.getByLabel("Número de empleado")).toBeEditable();
  const art = page.locator("main [data-welcome] > div:first-child");
  await expect(art).toHaveCSS("pointer-events", "none");
  const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  const logo = art.locator("svg:visible");
  await expect(logo).toHaveCount(1);
  await expect(art).toHaveCSS("background-color", dark ? "rgb(27, 16, 53)" : "rgb(201, 182, 255)");
  await expect(logo).toHaveCSS("color", dark ? "rgb(255, 255, 255)" : "rgb(27, 16, 53)");
  await expect(logo.locator("path")).toHaveCount(7);
  await expect(logo.locator('path[fill="' + MARCA.hoy + '"]')).toHaveCount(1);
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

for (const native of [false, true]) {
  test((native ? "APK" : "PWA") + " vacía el PIN equivocado y no lo reenvía", async ({ page }) => {
    const enviados: string[] = [];
    if (native) {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " ClarvexApp/test" });
      });
    }
    await page.route("**/api/auth/employee-login", async route => {
      const body = route.request().postDataJSON() as { pin?: string };
      if (body.pin) {
        enviados.push(body.pin);
        return route.fulfill({ status: 401, json: { error: "PIN incorrecto." } });
      }
      return route.fulfill({ json: {
        user: { name: "Alex", employeeNumber: "00128", avatar: "A", biometricEnabled: false },
        requiresPinSetup: false
      } });
    });
    const teclear = async (digitos: string) => {
      for (const digito of digitos) {
        if (native) await page.getByRole("button", { name: digito, exact: true }).click();
        else await page.keyboard.press(digito);
      }
    };
    await page.goto("/login");
    await page.getByLabel("Número de empleado").fill("00128");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Entrar con PIN" }).click();
    await expect(page.getByRole("heading", { name: "Ingresa tu PIN" })).toBeVisible();
    await teclear("1234");
    await expect(page.getByRole("alert").filter({ hasText: "PIN incorrecto." })).toBeVisible();
    await teclear("567");
    expect(enviados).toEqual(["1234"]);
    await teclear("8");
    await expect.poll(() => enviados).toEqual(["1234", "5678"]);
  });
}

for (const native of [false, true]) {
  for (const reduced of [false, true]) {
    test(`${native ? "APK" : "PWA"} confirma el PIN ${reduced ? "sin animar" : "con Firma"} antes del correo`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
      await page.addInitScript((isNative) => {
        if (isNative) {
          Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " ClarvexApp/test" });
        }
        // Registramos la transición aunque el navegador de CI tarde más que los 650 ms.
        new MutationObserver(() => {
          const status = document.querySelector("main [role=status]");
          if (status?.textContent?.includes("Acceso confirmado")) {
            document.documentElement.dataset.success = status.textContent;
          }
        }).observe(document, { childList: true, subtree: true });
      }, native);
      let attempts = 0;
      await page.route("**/api/auth/employee-login", async route => {
        const { action } = route.request().postDataJSON();
        if (action === "login" && ++attempts === 1) {
          return route.fulfill({ status: 401, json: { error: "PIN incorrecto." } });
        }
        return route.fulfill({ json: {
          user: { name: action === "login" ? "Alex Rivera" : "Alex", employeeNumber: "00129", role: "ASESOR" },
          needsEmail: true, requiresPinSetup: false
        } });
      });
      await page.goto("/login");
      await page.getByLabel("Número de empleado").fill("00129");
      await page.getByRole("button", { name: "Continuar" }).click();
      await page.getByRole("button", { name: "Entrar con PIN" }).click();
      await expect(page.getByRole("heading", { name: "Ingresa tu PIN" })).toBeVisible();
      const html = page.locator("html");
      for (const digit of "1234") await page.keyboard.press(digit);
      await expect(page.getByRole("alert").filter({ hasText: "PIN incorrecto." })).toBeVisible();
      expect(await html.getAttribute("data-success")).toBeNull();
      for (const digit of "5678") await page.keyboard.press(digit);
      await expect(page.getByText("Tu correo", { exact: true })).toBeVisible();
      // La hoja global de PWA reutiliza el color del enlace para el fondo del botón.
      // Un enlace lila en oscuro no puede ser el fondo de una etiqueta blanca.
      const save = page.getByRole("button", { name: "Guardar y entrar" });
      await expect(save).toHaveCSS("background-color", "rgb(91, 47, 192)");
      await expect(save).toHaveCSS("color", "rgb(255, 255, 255)");
      expect(await html.getAttribute("data-success")).toBe(reduced ? null : "Hola, AlexAcceso confirmado");
      expect(attempts).toBe(2);
    });
  }
}

for (const native of [false, true]) {
  test((native ? "APK" : "PWA") + " enciende la letra de Monterrey y cabe con teclado a 360 px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 400 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (native) {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " ClarvexApp/test" });
      });
    }
    // A las 05:59 UTC aún es el día anterior en Monterrey.
    await page.clock.setFixedTime(new Date("2026-12-14T05:59:00Z"));
    await page.goto("/login");
    const field = page.getByLabel("Número de empleado");
    await field.fill("00129");
    const logo = page.locator("main [data-welcome]").getByRole("img", { name: "Clarvex" });
    for (let i = 0; i < 7; i++) {
      await page.clock.setFixedTime(new Date(Date.UTC(2026, 11, 14 + i, 5, 59)));
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await expect(logo.locator('path[fill="' + MARCA.hoy + '"]')).toHaveAttribute("d", LETRAS[i].d);
    }
    await expect(field).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Continuar" })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
}
