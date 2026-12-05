import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import {
  ROLE_PLAY, ROLE_PLAY_ITEMS, esGerencia, marcaDeTienda, marcadosValidos, nivelRolePlay, puntajeRolePlay
} from "../lib/role-play";
import { latin1, rolePlaysPdf, type RolePlayParaPdf } from "../lib/role-play-pdf";

/*
 * Las casillas marcadas de los cuatro formatos en papel de la tienda (enero de
 * 2026), copiadas punto por punto y sin los nombres reales. Son la prueba de
 * cómo se calcula el puntaje: el papel imprimió 63, 74, 84 y 79 %.
 */
const BASE = ["ubica-mercancia", "tres-preguntas", "probador", "caracteristicas", "objeciones", "twist", "conocimiento", "crm", "despedida"];
const PAPEL: Array<{ nombre: string; marcados: string[]; impreso: number; color: "rojo" | "naranja" }> = [
  { nombre: "Asesor A", impreso: 63, color: "rojo", marcados: [...BASE, "saludo", "zapatos-accesorios", "accesorios"] },
  { nombre: "Asesor B", impreso: 74, color: "rojo", marcados: [...BASE, "tipo-abordaje", "saludo", "frases-poder", "look-completo", "zapatos-accesorios"] },
  { nombre: "Asesor C", impreso: 84, color: "naranja", marcados: [...BASE, "tipo-abordaje", "saludo", "frases-poder", "look-completo", "zapatos-accesorios", "accesorios", "facturacion"] },
  { nombre: "Asesor D", impreso: 79, color: "naranja", marcados: [...BASE, "tipo-abordaje", "saludo", "frases-poder", "look-completo", "zapatos-accesorios", "accesorios"] }
];

test("role play: la lista es la del papel, 19 puntos en 5 etapas y 8 conductas clave", () => {
  assert.equal(ROLE_PLAY.length, 5);
  assert.equal(ROLE_PLAY_ITEMS.length, 19);
  assert.equal(ROLE_PLAY_ITEMS.filter((item) => item.clave).length, 8);
  assert.equal(new Set(ROLE_PLAY_ITEMS.map((item) => item.id)).size, 19, "los ids no se repiten");
});

for (const caso of PAPEL) {
  test(`role play: ${caso.nombre} da el ${caso.impreso} % que imprimió el papel, sin pesar las estrellas`, () => {
    assert.equal(puntajeRolePlay(caso.marcados), caso.impreso);
    assert.equal(nivelRolePlay(caso.impreso), caso.color);
  });
}

test("role play: un punto que no existe o repetido no sube el puntaje", () => {
  assert.equal(puntajeRolePlay(["saludo", "saludo", "inventado", "saludo"]), puntajeRolePlay(["saludo"]));
  assert.deepEqual(marcadosValidos(["despedida", "x", "ubica-mercancia"]), ["ubica-mercancia", "despedida"]);
  assert.equal(puntajeRolePlay([]), 0);
  assert.equal(puntajeRolePlay(ROLE_PLAY_ITEMS.map((item) => item.id)), 100);
});

test("role play: los cortes de color", () => {
  assert.equal(nivelRolePlay(0), "rojo");
  assert.equal(nivelRolePlay(74), "rojo");
  assert.equal(nivelRolePlay(75), "naranja");
  assert.equal(nivelRolePlay(89), "naranja");
  assert.equal(nivelRolePlay(90), "verde");
});

test("role play: la marca sale del nombre de la tienda", () => {
  assert.deepEqual(marcaDeTienda("TH SAN AGUSTIN"), { nombre: "TOMMY HILFIGER", bandera: true });
  assert.deepEqual(marcaDeTienda("GUESS Galerías"), { nombre: "GUESS", bandera: false });
  assert.equal(marcaDeTienda("CK Valle").nombre, "CALVIN KLEIN");
});

test("role play: solo gerencia registra", () => {
  assert.ok(esGerencia({ role: "GERENTE" }));
  assert.ok(esGerencia({ role: "SUBGERENTE" }));
  assert.ok(esGerencia({ role: "ASESOR", platformAdmin: true }));
  assert.ok(!esGerencia({ role: "ASESOR" }));
});

test("role play: el texto escrito a mano no tumba el PDF (Helvetica solo sabe Latin-1)", () => {
  assert.equal(latin1("“Excelente” — ¿qué tal? 😀 Ñandú"), "\"Excelente\" - ¿qué tal?  Ñandú");
});

// PNG de 1×1 válido: basta para comprobar que la firma se incrusta.
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

function rp(nombre: string, marcados: string[], extra: Partial<RolePlayParaPdf> = {}): RolePlayParaPdf {
  return {
    tienda: "TH SAN AGUSTIN", evaluado: { nombre, esAsesor: true }, evaluador: { nombre: "Gerencia" }, fecha: "2026-01-12",
    modalidad: "CON_CLIENTE", marcados, queHizoBien: "Ofrecer GWP antes de llegar a caja", queDejo: "Interactuar más",
    comoMejorar: "Tratar de interactuar más con el cliente", firmaEvaluador: PIXEL, firmaEvaluado: PIXEL, ...extra
  };
}

test("role play: el PDF lleva una página por role play, con firmas", async () => {
  const bytes = await rolePlaysPdf(PAPEL.map((caso) => rp(caso.nombre, caso.marcados)));
  assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), "%PDF");
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 4);
});

test("role play: una firma dañada o comillas tipográficas no impiden sacar el PDF", async () => {
  const bytes = await rolePlaysPdf([rp("Persona “con” comillas", [], { firmaEvaluador: "data:image/png;base64,AAAA", firmaEvaluado: null, queDejo: "—" })]);
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1);
});

test("role play: las rutas exigen gerencia para escribir y pasan por la lista de Retool", () => {
  const leer = (ruta: string) => readFileSync(resolve(process.cwd(), ruta), "utf8");
  const alta = leer("app/api/role-plays/route.ts");
  assert.match(alta, /if \(!esGerencia\(session\)\)/);
  assert.match(alta, /denyDemo\(session\)/);
  assert.match(alta, /conIdempotencia/);
  assert.match(leer("app/api/role-plays/[id]/route.ts"), /if \(!esGerencia\(session\)\)/);
  // El PDF de alguien más solo lo saca gerencia.
  assert.match(leer("app/api/role-plays/pdf/route.ts"), /esGerencia\(session\) \? \{\} : \{ evaluatedId: session\.userId \}/);
  /*
   * ⚠️ Las tres tienen que aceptar la sesión de Retool: con `requireSession()` a
   * secas, Clarvex One recibía «Sesion requerida» y la pestaña no cargaba. Pasó
   * el mismo día que se publicó.
   */
  for (const ruta of ["app/api/role-plays/route.ts", "app/api/role-plays/[id]/route.ts", "app/api/role-plays/pdf/route.ts"]) {
    const fuente = leer(ruta);
    assert.ok(fuente.includes("requireSessionOrRetool(request"), `${ruta} no acepta la sesión de Retool`);
    assert.ok(!/requireSession\(\)/.test(fuente), `${ruta} usa requireSession() a secas`);
  }
  // Desde Retool el evaluador puede ser inventado: se comprueba que exista antes de guardar.
  assert.match(alta, /const evaluador = await prisma\.user\.findFirst/);
  const middleware = leer("middleware.ts");
  assert.ok(middleware.includes('"/api/role-plays",'));
  assert.ok(middleware.includes('"/api/role-plays/pdf",'));
});
