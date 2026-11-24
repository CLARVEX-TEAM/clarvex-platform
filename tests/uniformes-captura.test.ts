import { test } from "node:test";
import assert from "node:assert/strict";
import { uniformCapture } from "../lib/uniform-day-input";
import { DEFAULT_UNIFORMS, mergeWithDefaults, outfitFor } from "../lib/uniforms";

const dia = { ...DEFAULT_UNIFORMS[1], womanTop: "  Verde olivo  ", manTop: "Color libre", version: null };
const pedido = { storeId: "prueba", actor: "Gerencia de prueba", days: [dia] };

test("un color nuevo y una playera de color libre pasan a ambas variantes del día", () => {
  const [editado] = uniformCapture.parse(pedido).days;
  const semana = mergeWithDefaults([{ ...editado, note: editado.note ?? null }]);
  assert.equal(outfitFor(semana[1], "MUJER").top, "Verde olivo");
  assert.equal(outfitFor(semana[1], "HOMBRE").top, "Color libre");
  assert.equal(semana[2], DEFAULT_UNIFORMS[2]);
});
test("la edición requiere una versión por día y rechaza duplicados, índices y prendas inválidas", () => {
  for (const days of [[], [dia, dia], [{ ...dia, version: undefined }], [{ ...dia, weekday: 7 }],
    [{ ...dia, womanTop: " " }], [{ ...dia, note: "a".repeat(201) }]]) {
    assert.equal(uniformCapture.safeParse({ ...pedido, days }).success, false);
  }
});
