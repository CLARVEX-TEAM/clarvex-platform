import assert from "node:assert/strict";
import test from "node:test";
import { firmarLectura, abrirLectura, repartoEsperado, ConflictoPos, type LecturaCorte } from "@/lib/pos-corte";

const lectura: LecturaCorte = {
  storeId: "tienda-prueba", date: "2026-01-23", revision: 1, conIva: 941.53, sinIva: 811.66,
  ventas: [{ employeeNumber: "A", dailySales: 900.08 }],
  externas: [{ posName: "Externa A", dailySales: -44.21 }, { posName: "Externa B", dailySales: -44.21 }]
};
const asignaciones = lectura.externas.map(f => ({ posName: f.posName, employeeNumber: "A" }));
test("la lectura vincula la tienda, el día, la revisión y los importes", () => {
  const token = firmarLectura(lectura, "prueba");
  assert.deepEqual(abrirLectura(token, "prueba", lectura.storeId), lectura);
  for (const [valor, tienda, clave] of [[token, "otra", "prueba"], [token, lectura.storeId, "otra"],
    [firmarLectura({ ...lectura, revision: 2 }, "prueba").split(".")[0] + "." + token.split(".")[1], lectura.storeId, "prueba"]]) {
    assert.throws(() => abrirLectura(valor, clave, tienda), ConflictoPos);
  }
});
test("el reparto conserva los centavos y rechaza asignaciones incompletas o duplicadas", () => {
  assert.equal(repartoEsperado(lectura, asignaciones).ventas.get("A"), 81166);
  for (const filas of [[], asignaciones.slice(1), [asignaciones[0], asignaciones[0]]])
    assert.throws(() => repartoEsperado(lectura, filas), ConflictoPos);
});
test("dos devoluciones a una persona sin línea POS usan su base una sola vez", () => {
  const filas = asignaciones.map(a => ({ ...a, employeeNumber: "B", base: 100 }));
  assert.equal(repartoEsperado(lectura, filas).ventas.get("B"), 1158);
  assert.throws(() => repartoEsperado(lectura, [{ ...filas[0], base: undefined }, filas[1]]), ConflictoPos);
  assert.throws(() => repartoEsperado(lectura, [filas[0], { ...filas[1], base: 10 }]), ConflictoPos);
});
