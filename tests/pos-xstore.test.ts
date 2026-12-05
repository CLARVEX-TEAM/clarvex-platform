import assert from "node:assert/strict";
import test from "node:test";
import { matchPosRows, mismoNumero, type PosCapture } from "../lib/pos-productivity";
import {
  fechaDelInforme, piezasDeLaFila, xstoreCaptureRows, xstoreReadingProblems, XSTORE_SIN_CONFIRMAR,
  type XstoreReport, type XstoreRow
} from "../lib/pos-xstore";
import { validateXstoreText } from "../lib/pos-xstore-vision";

/*
 * Las once filas del ejemplo del manual de administración de Xstore (pág. 56),
 * que son datos de prueba de la propia capacitación de Axo. Lo único cambiado
 * es el rango: el ejemplo es de una semana y aquí va de un día.
 *
 * Sirven justo porque son reales en lo que importa: el redondeo. Las once
 * ventas suman 47,120.80 y el Total impreso dice 47,120.79.
 */
const fila = (id: string, name: string, transactions: number, avgArticles: number, avgAmount: number, sales: number): XstoreRow => ({
  id, name, transactions, avgArticles, avgAmount, discountPct: 0, returnsPct: 0, returns: 0, sales
});
const FILAS: XstoreRow[] = [
  fila("0012345", "PIÑA, JORGE RODRIGO", 17, 2.76, 1599.92, 27198.67),
  fila("0023456", "GOMEZ, FRANCISCO JAVIER", 5, 1.8, 579.38, 2896.91),
  fila("0034567", "PROMOTOR, SOFIA ESMERALDA", 3, 2, 255.86, 767.59),
  fila("0034568", "ALVARADO, HILLARY KIMBERLY", 3, 2, 255.86, 767.59),
  fila("0067097", "GUTIERREZ", 2, 2, 191.98, 383.97),
  fila("0068954", "MONZON", 2, 2, 207.33, 414.66),
  fila("0073290", "OSORIO", 1, 2, 169.14, 169.14),
  fila("0098421", "SANCHEZ", 1, 2, 169.14, 169.14),
  fila("0100883", "DE LA CRUZ", 1, 2, 169.14, 169.14),
  fila("100", "Jones, James", 9, 1.89, 1555.12, 13996.06),
  fila("2", "Smith, John", 1, 2, 187.93, 187.93)
];
const informe = (rows = FILAS, total: XstoreReport["total"] = { returns: 0, sales: 47120.79 }): XstoreReport => ({
  from: "2026-07-09", to: "2026-07-09", storeNumber: "738", rows, total
});
/** Como lo devolvería el modelo: fechas impresas y la fila de dos renglones. */
const respuesta = (cambios: Record<string, unknown> = {}) => JSON.stringify({
  desde: "09/07/2026", hasta: "09/07/2026", storeNumber: "738",
  rows: FILAS.map((row) => ({ ...row })), total: { returns: 0, sales: 47120.79 }, ...cambios
});

test("Xstore: el ejemplo del manual se lee y cuadra, con el centavo de redondeo del Total", () => {
  const result = validateXstoreText(respuesta());
  assert.ok(result.ok, result.ok ? "" : result.reason);
  assert.equal(result.value.from, "2026-07-09");
  assert.equal(result.value.rows.length, 11);
  assert.equal(result.value.rows[0].id, "0012345");
});

test("Xstore: las fechas se convierten aquí, con el día primero, y nunca se adivinan", () => {
  assert.equal(fechaDelInforme("06/07/2026"), "2026-07-06");
  assert.equal(fechaDelInforme("9/7/2026"), "2026-07-09");
  assert.equal(fechaDelInforme("31/02/2026"), null);
  assert.equal(fechaDelInforme("2026-07-06"), null);
  assert.equal(fechaDelInforme("07/31/2026"), null, "formato de EE. UU.: el mes 31 no existe");
});

test("Xstore: las piezas salen del promedio por las transacciones, y solo si dan un entero", () => {
  assert.equal(piezasDeLaFila({ transactions: 17, avgArticles: 2.76 }), 47);
  assert.equal(piezasDeLaFila({ transactions: 9, avgArticles: 1.89 }), 17);
  assert.equal(piezasDeLaFila({ transactions: 5, avgArticles: 1.8 }), 9);
  assert.equal(piezasDeLaFila({ transactions: 0, avgArticles: 0 }), 0);
  // 2.70 × 17 = 45.9 y 46/17 = 2.7059: más de medio centésimo, así que se leyó mal.
  assert.equal(piezasDeLaFila({ transactions: 17, avgArticles: 2.7 }), null);
  // Con cien o más transacciones caben dos enteros: no se adivina.
  assert.equal(piezasDeLaFila({ transactions: 120, avgArticles: 2 }), null);
});

test("Xstore: un dígito mal leído en las ventas rompe el importe medio y pide relectura", () => {
  const rows = FILAS.map((row) => ({ ...row }));
  rows[0].sales = 27189.67;
  const result = validateXstoreText(respuesta({ rows }));
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.reason, /PIÑA/);
    assert.notEqual(result.retryable, false, "un dígito mal leído sí se arregla releyendo");
  }
});

test("Xstore: una fila que el lector no vio la delata el Total", () => {
  const problems = xstoreReadingProblems(informe(FILAS.slice(1)));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /Ventas: las 10 filas suman 19922\.13 y el Total dice 47120\.79/);
});

test("Xstore: sin la fila Total la lectura no se acepta", () => {
  assert.match(xstoreReadingProblems(informe(FILAS, null)).join(), /Total/);
});

test("Xstore: un informe de varios días se rechaza sin releer", () => {
  const result = validateXstoreText(respuesta({ desde: "06/07/2026", hasta: "12/07/2026" }));
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.retryable, false);
    assert.match(result.reason, /Fecha específica/);
  }
});

test("Xstore: con cero transacciones no puede haber ventas ni piezas", () => {
  const problems = xstoreReadingProblems(informe([{ ...FILAS[6], transactions: 0 }], { returns: 0, sales: 169.14 }));
  assert.ok(problems.some((p) => /0 transacciones/.test(p)));
});

test("Xstore: mientras no se confirme el IVA, se lee y se comprueba pero no se captura", () => {
  assert.equal(XSTORE_SIN_CONFIRMAR.ventasIncluyenIva, null,
    "cambiar esto es una decisión que mueve la venta un 14 %: ver XSTORE_SIN_CONFIRMAR");
  const result = xstoreCaptureRows(informe());
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.pendiente, true);
    assert.match(result.error, /11 empleados y 47120\.80 de ventas/);
    assert.match(result.error, /IVA/);
  }
});

test("Xstore: confirmado que trae IVA, se divide como el reporte de hoy", () => {
  const result = xstoreCaptureRows(informe(), { ventasIncluyenIva: true });
  assert.ok(result.ok);
  const pina = result.value.rows[0];
  assert.equal(pina.dailySales, 23447.13);
  assert.equal(pina.transactions, 17);
  assert.equal(pina.pieces, 47);
  assert.equal(pina.posId, "0012345");
  // Sin bruto ni descuento en pesos no hay margen que prellenar.
  assert.equal(pina.grossSales, null);
  assert.equal(pina.discountAmount, null);
  assert.equal(result.value.conIva, 47120.8);
});

test("Xstore: confirmado que viene sin IVA, se guarda tal cual y el corte lo reconstruye", () => {
  const result = xstoreCaptureRows(informe(), { ventasIncluyenIva: false });
  assert.ok(result.ok);
  assert.equal(result.value.rows[0].dailySales, 27198.67);
  assert.equal(result.value.conIva, 54660.13);
});

test("Xstore: una devolución detiene la captura automática aunque el IVA esté confirmado", () => {
  const rows = [{ ...FILAS[6], returns: 300, returnsPct: 12.5, sales: -130.86, avgAmount: -130.86 }];
  const result = xstoreCaptureRows(informe(rows, { returns: 300, sales: -130.86 }), { ventasIncluyenIva: true });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.pendiente, true);
    assert.match(result.error, /OSORIO tiene devoluciones/);
  }
});

/* ─── El ID del POS confirma, no decide ─────────────────────────────────── */

const captura = (name: string, posId: string | null, dailySales = 100): PosCapture => ({
  name, posId, dailySales, transactions: 1, pieces: 1, grossSales: null, discountAmount: null
});
const gente = [
  { id: "a", name: "FRANCISCO GOMEZ LUNA", employeeNumber: "81001" },
  { id: "b", name: "MARIA GOMEZ RUIZ", employeeNumber: "81002" },
  { id: "c", name: "ITZEL OSORIO", employeeNumber: "81003" }
];

test("Xstore: el ID desempata dos personas con el mismo apellido", () => {
  const match = matchPosRows([captura("GOMEZ", "0081002")], gente);
  assert.deepEqual(match.matched.map((m) => m.user.id), ["b"]);
  assert.equal(match.ambiguous.length, 0);
});

test("Xstore: si el nombre y el ID apuntan a personas distintas, es ambiguo", () => {
  const match = matchPosRows([captura("OSORIO", "81001")], gente);
  assert.equal(match.matched.length, 0);
  assert.equal(match.ambiguous.length, 1);
});

test("Xstore: un ID sin nombre que encaje no basta para asignar la venta", () => {
  const match = matchPosRows([captura("PEREZ", "81003")], gente);
  assert.deepEqual(match.unmatched, ["PEREZ"]);
});

test("Xstore: sin ID, el emparejamiento es el de siempre", () => {
  assert.equal(matchPosRows([captura("GOMEZ", null)], gente).ambiguous.length, 1);
  assert.deepEqual(matchPosRows([captura("OSORIO", null)], gente).matched.map((m) => m.user.id), ["c"]);
});

test("Xstore: los números se comparan sin ceros a la izquierda y solo si son números", () => {
  assert.ok(mismoNumero("0081893", "81893"));
  assert.ok(!mismoNumero("81893", "81894"));
  assert.ok(!mismoNumero("DEMO-100", "100"));
  assert.ok(!mismoNumero("", ""));
  assert.ok(mismoNumero("0", "000"));
});
