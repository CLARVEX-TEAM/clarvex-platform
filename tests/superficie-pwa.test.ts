import assert from "node:assert/strict";
import test from "node:test";
import { esPaginaPwa, ROUTES_WITH_NAV, showsBottomNav } from "../lib/rutas-telefono";

test("el diseño PWA cubre todas las pantallas operativas con barra", () => {
  for (const ruta of ROUTES_WITH_NAV) assert.equal(esPaginaPwa(ruta), true, ruta);
});

test("las conversaciones y casos de soporte llevan tema sin añadir navegación inferior", () => {
  for (const ruta of ["/chat/conversacion-1", "/soporte/caso-1"]) {
    assert.equal(esPaginaPwa(ruta), true, ruta);
    assert.equal(showsBottomNav(ruta), false, ruta);
  }
});

test("el escritorio, impresión y verificación pública conservan su superficie", () => {
  for (const ruta of ["/escritorio", "/escritorio/pendientes", "/conteos/marbetes/imprimir", "/v/persona-1", "/producto", "/privacidad", "/", "/pendientes-inexistente"]) {
    assert.equal(esPaginaPwa(ruta), false, ruta);
  }
});
