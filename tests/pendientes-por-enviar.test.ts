import assert from "node:assert/strict";
import test from "node:test";
import { conEstadosPorEnviar, RUTA_DE_ESTADO, rutaDeEstado } from "../lib/pendientes-por-enviar";

const lista = [{ id: "a", status: "pendiente" as const }, { id: "b", status: "en proceso" as const }];

test("lo cambiado sin señal se ve cambiado, y manda lo último", () => {
  const rutas = [rutaDeEstado("a", "pendiente", "EN_PROCESO"), rutaDeEstado("a", "en proceso", "COMPLETADO")];
  assert.deepEqual(conEstadosPorEnviar(lista, rutas).map(p => p.status), ["completado", "en proceso"]);
  assert.equal(conEstadosPorEnviar(lista, []), lista, "sin nada por enviar no se rehace la lista");
});

test("la dirección lleva lo que se veía y lo que se pidió", () => {
  const ruta = rutaDeEstado("abc", "en proceso", "COMPLETADO");
  assert.match(ruta, RUTA_DE_ESTADO);
  const url = new URL(ruta, "https://x.test");
  assert.deepEqual([url.searchParams.get("antes"), url.searchParams.get("ahora")], ["EN_PROCESO", "COMPLETADO"]);
});

test("una dirección de otra cosa no toca los pendientes", () => {
  assert.deepEqual(conEstadosPorEnviar(lista, ["/api/pendings", "/api/announcements/a/read"]), lista);
});
