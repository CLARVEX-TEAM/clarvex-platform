import { expect, test } from "@playwright/test";

// El service worker recarga la página al instalarse y borraría lo anotado.
test.use({ serviceWorkers: "block" });

// La tarjeta puede llevar horas abierta y su enlace dura diez minutos.
test("cada toque en «Descargar e instalar» usa un enlace nuevo", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " ClarvexApp/1.9" });
    const usados: string[] = [];
    (window as any).__usados = usados;
    const plugins: Record<string, unknown> = {
      App: { getInfo: async () => ({ version: "1.9", build: "11" }), addListener: async () => ({ remove: async () => {} }) },
      Actualizador: {
        puedeInstalar: async () => ({ permitido: true }),
        addListener: async () => ({ remove: async () => {} }),
        descargarEInstalar: async ({ url }: { url: string }) => { usados.push(url); }
      }
    };
    (window as any).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      isPluginAvailable: (n: string) => n in plugins,
      registerPlugin: (n: string) => plugins[n],
      Plugins: plugins
    };
  });
  // El aviso de web nueva sale en el mismo sitio y aquí no viene al caso.
  await page.route("**/api/version", (ruta) => ruta.fulfill({ status: 503 }));
  let pedidos = 0;
  await page.route("**/api/app/version", (ruta) =>
    ruta.fulfill({ json: {
      hay: true, versionCode: 12, versionName: "1.10", novedades: [], bytes: 4096, sha256: "x",
      url: `/api/app/apk?t=enlace${++pedidos}`
    } })
  );
  await page.goto("/login");
  const boton = page.getByRole("button", { name: /Descargar e instalar/ });
  await expect(boton).toBeVisible();
  const vistos = pedidos;
  await boton.click();
  await expect.poll(() => page.evaluate(() => (window as any).__usados.length)).toBe(1);
  await boton.click();
  await expect.poll(() => page.evaluate(() => (window as any).__usados.length)).toBe(2);
  const usados: string[] = await page.evaluate(() => (window as any).__usados);
  expect(usados.map((u) => new URL(u).search)).toEqual([`?t=enlace${vistos + 1}`, `?t=enlace${vistos + 2}`]);
});
