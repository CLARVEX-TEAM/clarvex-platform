import assert from "node:assert/strict";
import { test } from "node:test";
import { decidirOrigen, horaPowerBi, marcaDeDatos, textoOrigen } from "../lib/origen-venta";

const AHORA = new Date("2026-12-22T02:33:00Z"); // 21 dic, 8:33 p.m. en Monterrey
const OCHO_CINCO = "2026-12-22T02:05:00.000Z";

test("la hora de Power BI se lee en español y en inglés", () => {
  for (const texto of ["21/12/26 20:05", "12/21/26, 8:05 PM", "Datos actualizados el 21/12/2026 8:05:12 p. m.", "Última actualización: 21/12/26, 20:05:12"]) {
    assert.equal(horaPowerBi(texto, AHORA)?.toISOString(), OCHO_CINCO, texto);
  }
});

test("día y mes ambiguos: vale el que cae cerca de ahora", () => {
  const dosDeEnero = new Date("2027-01-02T20:00:00Z");
  assert.equal(horaPowerBi("02/01/27 13:00", dosDeEnero)?.toISOString(), "2027-01-02T19:00:00.000Z");
  assert.equal(horaPowerBi("1/2/27, 1:00 PM", dosDeEnero)?.toISOString(), "2027-01-02T19:00:00.000Z");
});

test("sin hora, vieja o futura no se inventa", () => {
  for (const texto of ["21/12/26", "Datos actualizados el 21/12/26", "10/12/26 20:05", "21/12/26 23:59", "21/12/26 25:10", "", null]) {
    assert.equal(horaPowerBi(texto, AHORA), null, String(texto));
  }
});

test("Power BI después del corte: manda Power BI, con la hora de sus datos", () => {
  const origen = decidirOrigen({
    ventaEn: new Date("2026-12-22T02:33:10.906Z"),
    corteEn: new Date("2026-12-22T00:24:58.550Z"),
    powerBi: { en: new Date("2026-12-22T02:33:11.063Z"), detalle: "4 personas · venta 86119.00" + marcaDeDatos(new Date(OCHO_CINCO)) }
  });
  assert.equal(origen?.fuente, "power-bi");
  assert.equal(textoOrigen(origen!, "2026-12-21"), "Power BI · datos: 8:05 p.m. · leído: 8:33 p.m.");
});

test("una lectura sin hora de datos solo dice cuándo se leyó", () => {
  const origen = decidirOrigen({ ventaEn: AHORA, corteEn: null, powerBi: { en: AHORA, detalle: "4 personas · venta 1.00" } });
  assert.equal(textoOrigen(origen!, "2026-12-21"), "Power BI · leído: 8:33 p.m.");
});

test("el corte del POS posterior manda, y si fue otro día se dice", () => {
  const origen = decidirOrigen({
    ventaEn: new Date("2026-12-22T00:24:58.435Z"),
    corteEn: new Date("2026-12-22T00:24:58.550Z"),
    powerBi: { en: new Date("2026-12-21T22:04:09Z"), detalle: null }
  });
  assert.equal(textoOrigen(origen!, "2026-12-21"), "Corte del POS · 6:24 p.m.");
  assert.equal(textoOrigen(origen!, "2026-12-17"), "Corte del POS · 21 dic, 6:24 p.m.");
});

test("una venta más nueva que el corte y la lectura es captura manual", () => {
  const origen = decidirOrigen({ ventaEn: AHORA, corteEn: new Date("2026-12-22T00:00:00Z"), powerBi: null });
  assert.equal(textoOrigen(origen!, "2026-12-21"), "Captura manual · 8:33 p.m.");
  assert.equal(decidirOrigen({ ventaEn: null, corteEn: null, powerBi: null }), null);
});
