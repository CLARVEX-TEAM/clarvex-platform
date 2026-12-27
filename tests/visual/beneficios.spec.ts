import { SignJWT } from "jose";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const beneficio = (id: string, marca: string, extra: Record<string, unknown> = {}) => ({
  id,
  marca,
  tipo: "CODIGO",
  categorias: ["Alimentos"],
  beneficio: "Hasta 20% de descuento en tu consumo",
  codigo: "BENEFITHUB",
  requisito: null,
  comoUsar: "1. Haz clic en Usar en BenefitHub.\n2. Muestra el código en caja.",
  sitio: null,
  cupon: null,
  portal: `https://axocompensation.benefithub.com/app/vendor/${id}`,
  vence: null,
  ...extra
});

const catalogo = {
  hoy: "2026-12-18",
  portal: "https://axocompensation.benefithub.com/app/discounts/home",
  axo: [
    beneficio("a1", "Grupo Axo Old Navy", { tipo: "EMPLEADO_AXO", categorias: ["Moda"], beneficio: "50% de Descuento", codigo: null, requisito: "Credencial o recibo de Axo", logo: "/beneficios/oldnavy.mx.webp" })
  ],
  destacados: [
    { ...beneficio("d1", "Opticas Devlyn", { categorias: ["Salud y Belleza"], beneficio: "Hasta 25% en Descuento en Lentes", codigo: "10820 / BENEFITHUB" }), motivo: "Hay un Devlyn dentro de Plaza Fiesta San Agustín" },
    { ...beneficio("d2", "Sushiitto", { vence: "2026-12-31" }), motivo: "Para comer" }
  ],
  resto: [beneficio("r1", "Tutti Frutti", { beneficio: "Hasta 15% de Descuento en Helados" }), beneficio("r2", "Gimnaten", { categorias: ["Deportes"], beneficio: "Inscripción GRATIS" })],
  categorias: ["Alimentos", "Deportes", "Salud y Belleza"]
};

test("Beneficios: alianza, secciones, búsqueda y código", async ({ page, context, baseURL }, info) => {
  const token = await new SignJWT({ userId: "u", storeId: "s", role: "ASESOR", name: "Alex", employeeNumber: "1", sessionVersion: 0 })
    .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET ?? "playwright-secret-de-32-caracteres-min"));
  await context.addCookies([{ name: "clarvex.session", value: token, url: baseURL! }]);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => {
    sessionStorage.setItem("clarvex-splash", "1");
    localStorage.setItem("clarvex-whatsnew-2026-08-captura-propia", "1");
  });
  await page.route("**/api/**", async (route) => {
    const ruta = new URL(route.request().url()).pathname;
    if (ruta === "/api/auth/session") return route.fulfill({ json: { user: { id: "u", name: "Alex", role: "ASESOR", employeeNumber: "1", avatar: "A" } } });
    if (ruta === "/api/legal/accept") return route.fulfill({ json: { accepted: true } });
    if (ruta === "/api/beneficios") return route.fulfill({ json: catalogo });
    return route.fulfill({ status: 404, json: { error: "sin datos" } });
  });

  await page.goto("/beneficios");
  const logo = page.getByRole("img", { name: "BenefitHub" });
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("heading", { name: "Tu descuento de empleado" })).toBeVisible();
  await expect(page.getByText("Vence en 13 días")).toBeVisible();
  // El logo de la marca carga; sin logo va el ícono de su categoría.
  const logoMarca = page.locator('img[src="/beneficios/oldnavy.mx.webp"]');
  await expect(logoMarca).toBeVisible();
  await expect.poll(() => logoMarca.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath("beneficios.png"), fullPage: true });

  await page.getByRole("button", { name: /Opticas Devlyn/ }).click();
  await expect(page.getByRole("link", { name: /Usar en BenefitHub/ }).first()).toHaveAttribute("href", /vendor\/d1$/);
  await page.getByRole("button", { name: /Copiar/ }).click();
  await expect(page.getByText("Copiado")).toBeVisible();
  await page.screenshot({ path: info.outputPath("beneficios-abierto.png"), fullPage: true });

  await page.getByRole("searchbox").fill("helado");
  await expect(page.getByRole("heading", { name: "1 beneficio" })).toBeVisible();
  await expect(page.getByText("Tutti Frutti")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
