import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { claveDeFolio } from "../lib/inventory-kardex-entry";

/*
 * 17 de noviembre de 2026: un manifiesto subido tres veces. El guardado lo
 * rechazaba bien, pero quien recibe se enteraba hasta el final. La lectura del
 * PDF ahora marca las cajas que YA están en la ronda abierta.
 */
const fuente = readFileSync("app/api/admin/capture/inventory/manifest/route.ts", "utf8");

test("la lectura del manifiesto marca las cajas ya recibidas en la ronda ABIERTA", () => {
  assert.match(fuente, /getOpenRound\(/);
  assert.match(fuente, /alreadyReceived: yaRecibida\(/);
  // Solo recepciones: el mismo folio como traspaso es otro papel.
  assert.match(fuente, /type: "RECEPCION", reference: \{ in:/);
});

test("la caja se compara igual que en el candado del guardado", () => {
  // Mayúsculas y espacios no pueden hacer que la lectura diga «nueva» y el
  // guardado diga «repetida».
  assert.equal(
    claveDeFolio({ type: "RECEPCION", reference: " k0001abc " }),
    claveDeFolio({ type: "RECEPCION", reference: "K0001ABC" })
  );
  assert.match(fuente, /claveDeFolio\(previa\)/);
});
