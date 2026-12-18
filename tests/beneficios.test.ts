import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DESTACADOS,
  armarCatalogo,
  beneficioEnEspanol,
  coincide,
  dominioDeLogo,
  diasParaVencer,
  estaVigente,
  fechaDeVigencia,
  pideBeneficios,
  puedeVerBeneficios,
  textoParaBot,
  type Beneficio
} from "../lib/beneficios";
import datos from "../lib/beneficios-datos.json";

const todos = datos as Beneficio[];

function b(parcial: Partial<Beneficio>): Beneficio {
  return {
    id: "x1",
    marca: "Marca",
    tipo: "CODIGO",
    categorias: ["Alimentos"],
    beneficio: "10% de descuento",
    codigo: "BENEFITHUB",
    requisito: null,
    comoUsar: "Pasos",
    sitio: null,
    cupon: null,
    portal: "https://axocompensation.benefithub.com/app/vendor/x1",
    vence: null,
    ...parcial
  };
}

test("la vigencia del Excel viene en formato de EUA", () => {
  assert.equal(fechaDeVigencia("12/31/2026 (13 días)"), "2026-12-31");
  assert.equal(fechaDeVigencia("2/3/2027"), "2027-02-03");
  assert.equal(fechaDeVigencia(""), null);
});

test("el último día de vigencia todavía cuenta", () => {
  assert.equal(estaVigente(b({ vence: "2026-12-31" }), "2026-12-31"), true);
  assert.equal(estaVigente(b({ vence: "2026-12-31" }), "2027-01-01"), false);
  assert.equal(estaVigente(b({ vence: null }), "2030-01-01"), true);
  assert.equal(diasParaVencer(b({ vence: "2026-12-31" }), "2026-12-18"), 13);
});

test("se traduce solo el inglés del portal", () => {
  assert.equal(beneficioEnEspanol("up to 12% off"), "Hasta 12% de descuento");
  assert.equal(beneficioEnEspanol("15% off"), "15% de descuento");
  assert.equal(beneficioEnEspanol("Hasta 20% OFF en Cursos"), "Hasta 20% OFF en Cursos");
});

test("la demo y el kiosko no ven BenefitHub", () => {
  assert.equal(puedeVerBeneficios({ storeId: "clarvex-demo-store" }), true);
  assert.equal(puedeVerBeneficios({ storeId: "demo-showcase" }), false);
  assert.equal(puedeVerBeneficios({ storeId: "clarvex-demo-store", demo: true }), false);
  assert.equal(puedeVerBeneficios({ storeId: "clarvex-demo-store", checklistOnly: true }), false);
});

test("los vencidos no salen y un destacado no se repite abajo", () => {
  const catalogo = armarCatalogo(
    [
      b({ id: "dlwvq2rgcwlnk5v9", marca: "Devlyn" }),
      b({ id: "viejo", vence: "2026-01-01" }),
      b({ id: "axo", tipo: "EMPLEADO_AXO", codigo: null, requisito: "Credencial o recibo de Axo" }),
      b({ id: "otro", marca: "Otro" })
    ],
    "2026-12-18"
  );
  assert.deepEqual(catalogo.axo.map((x) => x.id), ["axo"]);
  assert.deepEqual(catalogo.destacados.map((x) => x.id), ["dlwvq2rgcwlnk5v9"]);
  assert.deepEqual(catalogo.resto.map((x) => x.id), ["otro"]);
});

test("la búsqueda ignora acentos y mayúsculas", () => {
  assert.equal(coincide(b({ marca: "Ópticas Devlyn" }), "optica"), true);
  assert.equal(coincide(b({ marca: "Sushi Itto" }), "gimnasio"), false);
});

test("el bot responde a descuentos de empleado, no al margen de la tienda", () => {
  assert.equal(pideBeneficios("¿qué descuentos para empleados tenemos?"), true);
  assert.equal(pideBeneficios("tengo cupones de benefithub?"), true);
  assert.equal(pideBeneficios("Beneficios"), true);
  assert.equal(pideBeneficios("cuánto descuento llevamos esta semana"), false);
  assert.equal(pideBeneficios("el margen de descuento"), false);
});

test("los datos del Excel están completos y cada destacado existe", () => {
  assert.ok(todos.length > 200);
  const ids = new Set(todos.map((x) => x.id));
  assert.equal(ids.size, todos.length, "hay convenios repetidos");
  for (const id of Object.keys(DESTACADOS)) assert.ok(ids.has(id), `falta el destacado ${id}`);
  for (const x of todos) {
    assert.ok(x.portal.startsWith("https://axocompensation.benefithub.com/app/vendor/"), x.marca);
    assert.ok(x.marca && x.beneficio, x.id);
  }
  assert.equal(todos.filter((x) => x.tipo === "EMPLEADO_AXO").length, 5);
});

test("el mensaje del bot lleva el descuento de Axo y el enlace", () => {
  const texto = textoParaBot(todos, "2026-12-18", "https://team.clarvex.tech/beneficios");
  assert.match(texto, /Old Navy: 50% de Descuento/);
  assert.match(texto, /team\.clarvex\.tech\/beneficios/);
  assert.ok(texto.length < 1500);
});

test("ninguna pantalla importa el JSON con los códigos", () => {
  const pagina = readFileSync(join(__dirname, "..", "app", "beneficios", "page.tsx"), "utf8");
  assert.doesNotMatch(pagina, /beneficios-datos/);
});

test("el logo sale del sitio de la marca, no de un intermediario", () => {
  assert.equal(dominioDeLogo({ sitio: "https://www.oldnavy.mx/" }), "oldnavy.mx");
  assert.equal(dominioDeLogo({ sitio: "https://www.awin1.com/cread.php?x=1" }), null);
  assert.equal(dominioDeLogo({ sitio: "https://clk.tradedoubler.com/click?p=1" }), null);
  assert.equal(dominioDeLogo({ sitio: "https://axocompensation.benefithub.com/api/x" }), null);
  assert.equal(dominioDeLogo({ id: "vkzr5j6qn0f5w3", sitio: "https://axocompensation.benefithub.com/api/x" }), "grupoaxo.com");
});

test("cada logo del catálogo existe en public/", () => {
  for (const x of todos) {
    if (!x.logo) continue;
    assert.match(x.logo, /^\/beneficios\/[a-z0-9.-]+\.webp$/, x.marca);
    assert.ok(existsSync(join(__dirname, "..", "public", x.logo)), `falta ${x.logo}`);
  }
});
