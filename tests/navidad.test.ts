import { test } from "node:test";
import assert from "node:assert/strict";
import { temporada, saludoDeTemporada } from "../lib/navidad";

test("Noche de tienda comienza y termina en la medianoche de Monterrey", () => {
  for (const [instante, valor] of [
    ["2026-12-01T05:59:59Z", ""], ["2026-12-01T06:00:00Z", "diciembre"],
    ["2026-12-24T06:00:00Z", "navidad"], ["2026-12-26T05:59:59Z", "navidad"],
    ["2026-12-26T06:00:00Z", "diciembre"], ["2027-01-01T05:59:59Z", "fin"],
    ["2027-01-01T06:00:00Z", "enero"], ["2027-01-06T05:59:59Z", "enero"],
    ["2027-01-06T06:00:00Z", ""], ["2027-07-04T06:00:00Z", ""]
  ]) assert.equal(temporada(new Date(instante)), valor, instante);
});

test("El saludo solo usa el primer nombre y se retira al terminar las fiestas", () => {
  assert.equal(saludoDeTemporada("navidad", "  Alex Rivera"), "¡Feliz Navidad, Alex!");
  assert.equal(saludoDeTemporada("enero"), "¡Feliz Año Nuevo!");
  assert.equal(saludoDeTemporada("", "Alex"), "");
});
