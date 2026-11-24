import assert from "node:assert/strict";
import test from "node:test";
import { diasConCambios, mensajeUniformes } from "../lib/uniformes-mensaje";
import { DEFAULT_UNIFORMS, mergeWithDefaults } from "../lib/uniforms";

test("materializar el horario por defecto y volver a guardarlo no genera avisos", () => {
  const semana = mergeWithDefaults(DEFAULT_UNIFORMS.map(d => ({ ...d, note: d.note ?? " " })));
  assert.deepEqual(diasConCambios(mergeWithDefaults([]), semana), []);
});

test("agrupa prendas y notas modificadas en orden semanal", () => {
  const semana = mergeWithDefaults([{ ...DEFAULT_UNIFORMS[5], note: "Color libre" },
    { ...DEFAULT_UNIFORMS[2], manTop: "Verde salvia", womanBottom: "Formal" }]);
  const dias = diasConCambios(DEFAULT_UNIFORMS, semana);
  assert.deepEqual(dias, [2, 5]);
  assert.match(mensajeUniformes(dias), /martes y viernes/);
  assert.deepEqual(diasConCambios(semana, semana), []);
  assert.match(mensajeUniformes([6]), /del \*sábado\*/);
});
