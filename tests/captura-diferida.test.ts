import assert from "node:assert/strict";
import test from "node:test";
import { destinoDeCaptura, horaDeConteo, type Conteo, type Intencion, type Renglon } from "@/lib/captura-diferida";

/** Entrega en orden varias capturas y devuelve cómo queda el marbete. */
function entregar(capturas: Array<[quien: string, slot: Conteo, piezas: number, intencion: Intencion]>, gerencia = false) {
  const renglon: Renglon = {};
  const errores: string[] = [];
  for (const [userId, slot, piezas, intencion] of capturas) {
    const destino = destinoDeCaptura(renglon, { slot, intencion, userId }, gerencia);
    if (!destino.ok) { errores.push(`${userId}:${piezas}`); continue; }
    renglon[`count${destino.slot}`] = piezas;
    renglon[`count${destino.slot}ById`] = userId;
  }
  return { piezas: [renglon.count1, renglon.count2, renglon.count3], errores };
}

test("dos personas cuentan el mismo marbete sin verse: valen los dos conteos", () => {
  assert.deepEqual(entregar([["ana", 1, 12, "nuevo"], ["luis", 1, 14, "nuevo"]]).piezas, [12, 14, undefined]);
});

test("la tercera persona queda en el 3º y la cuarta no borra a nadie", () => {
  const final = entregar([["a", 1, 10, "nuevo"], ["b", 1, 11, "nuevo"], ["c", 2, 10, "nuevo"], ["d", 1, 9, "nuevo"]]);
  assert.deepEqual(final, { piezas: [10, 11, 10], errores: ["d:9"] });
});

test("corregir lo propio sigue a su conteo aunque se haya movido", () => {
  assert.deepEqual(entregar([["ana", 1, 12, "nuevo"], ["luis", 1, 14, "nuevo"], ["luis", 1, 15, "propio"]], true).piezas, [12, 15, undefined]);
});

test("repetir la misma entrega no ocupa otro conteo", () => {
  assert.deepEqual(entregar([["ana", 1, 12, "nuevo"], ["ana", 1, 12, "nuevo"]]).piezas, [12, undefined, undefined]);
});

test("solo gerencia corrige a otra persona, y solo si lo pidió", () => {
  assert.deepEqual(entregar([["ana", 1, 12, "nuevo"], ["luis", 1, 9, "ajeno"]]), { piezas: [12, undefined, undefined], errores: ["luis:9"] });
  assert.deepEqual(entregar([["ana", 1, 12, "nuevo"], ["jefe", 1, 9, "ajeno"]], true).piezas, [9, undefined, undefined]);
});

test("nunca queda un 2º conteo sin 1º", () => {
  assert.deepEqual(entregar([["ana", 2, 12, "nuevo"]]).piezas, [12, undefined, undefined]);
});

test("la hora es la del conteo, salvo que el reloj del teléfono esté mal", () => {
  const ahora = new Date("2026-12-27T20:00:00Z");
  assert.equal(horaDeConteo(Date.parse("2026-12-27T15:00:00Z"), ahora).toISOString(), "2026-12-27T15:00:00.000Z");
  assert.equal(horaDeConteo(Date.parse("2027-05-01T00:00:00Z"), ahora), ahora);
  assert.equal(horaDeConteo(0, ahora), ahora);
});
