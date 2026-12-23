import { test } from "node:test";
import assert from "node:assert/strict";
import { cuentaAnioNuevo, hastaMedianoche, temporada, saludoDeTemporada } from "../lib/navidad";

test("Noche de tienda comienza y termina en la medianoche de Monterrey", () => {
  for (const [instante, valor] of [
    ["2026-12-01T05:59:59Z", ""], ["2026-12-01T06:00:00Z", "diciembre"],
    ["2026-12-24T06:00:00Z", "navidad"], ["2026-12-26T05:59:59Z", "navidad"],
    ["2026-12-26T06:00:00Z", "cuenta"], ["2026-12-31T05:59:59Z", "cuenta"],
    ["2026-12-31T06:00:00Z", "fin"], ["2027-01-01T05:59:59Z", "fin"],
    ["2027-01-01T06:00:00Z", "enero"], ["2027-01-06T05:59:59Z", "enero"],
    ["2027-01-06T06:00:00Z", ""], ["2027-07-04T06:00:00Z", ""]
  ]) assert.equal(temporada(new Date(instante)), valor, instante);
});

test("El saludo solo usa el primer nombre y se retira al terminar las fiestas", () => {
  assert.equal(saludoDeTemporada("navidad", "  Alex Rivera"), "¡Feliz Navidad, Alex!");
  assert.equal(saludoDeTemporada("enero"), "¡Feliz Año Nuevo!");
  assert.equal(saludoDeTemporada("", "Alex"), "");
});

test("El cronómetro llega a cero a la medianoche de Monterrey, no a la de otro huso", () => {
  const en = (iso: string) => cuentaAnioNuevo(Date.parse(iso));
  assert.deepEqual(en("2026-12-26T06:00:00Z"), { anio: 2027, dias: 6, horas: 0, minutos: 0, segundos: 0 });
  assert.deepEqual(en("2026-12-31T06:00:00Z"), { anio: 2027, dias: 1, horas: 0, minutos: 0, segundos: 0 });
  // A las 18:00 del 31 en UTC ya casi es 2027; en la tienda faltan seis horas más.
  assert.deepEqual(en("2027-01-01T00:00:00Z"), { anio: 2027, dias: 0, horas: 6, minutos: 0, segundos: 0 });
  assert.deepEqual(en("2027-01-01T05:59:59Z"), { anio: 2027, dias: 0, horas: 0, minutos: 0, segundos: 1 });
  assert.equal(en("2027-12-28T18:00:00Z").anio, 2028);
});

test("El cambio de día se programa para la medianoche de la tienda", () => {
  assert.equal(hastaMedianoche(Date.parse("2027-01-01T05:59:59Z")), 1000);
  assert.equal(hastaMedianoche(Date.parse("2027-01-01T06:00:00Z")), 86_400_000);
});
