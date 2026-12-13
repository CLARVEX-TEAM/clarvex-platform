import { test } from "node:test";
import assert from "node:assert/strict";
import { VENTANA_FEEDBACK_MS, opinionExplicita, pedidoVigente, primerNombre, textoGracias, textoPedido } from "@/lib/feedback-equipo";

test("saluda con el primer nombre, sin gritar", () => {
  assert.equal(primerNombre("JAZMIN CASTRO ZUÑIGA"), "Jazmin");
  assert.equal(primerNombre("  Sophia Corona Juarez "), "Sophia");
  assert.equal(primerNombre(null), "");
  assert.match(textoPedido("ALONSO TREVIÑO"), /^Hola, Alonso 👋/);
  assert.match(textoPedido(null), /^Hola 👋/);
});

test("el pedido nombra al equipo y trae las tres preguntas", () => {
  const texto = textoPedido("WAIRA ZITLALI POPOCA");
  assert.match(texto, /Clarvex Technology/);
  for (const nombre of ["Adrián Luna", "Israel González", "Ángel Martínez", "Hannia Valencia"]) {
    assert.ok(texto.includes(nombre), nombre);
  }
  assert.match(texto, /1\. .*\n2\. .*\n3\. /);
});

test("el agradecimiento usa el primer nombre", () => {
  assert.match(textoGracias("ITZEL SAIDY"), /^¡Gracias, Itzel! 🙌/);
  assert.match(textoGracias(""), /^¡Gracias! 🙌/);
});

test("el pedido vale tres días y nada más", () => {
  const pedido = new Date("2026-12-12T15:00:00Z");
  assert.equal(pedidoVigente(pedido, new Date(pedido.getTime() + 60_000)), true);
  assert.equal(pedidoVigente(pedido, new Date(pedido.getTime() + VENTANA_FEEDBACK_MS)), true);
  assert.equal(pedidoVigente(pedido, new Date(pedido.getTime() + VENTANA_FEEDBACK_MS + 1)), false);
  assert.equal(pedidoVigente(pedido, new Date(pedido.getTime() - 1)), false);
});

test("solo una respuesta expresa va a la encuesta, sin secuestrar la conversación", () => {
  assert.match(textoPedido(null), /Mi opinión/);
  assert.equal(opinionExplicita("Mi opinión: Menos avisos"), "Menos avisos");
  assert.equal(opinionExplicita("mi opinion, prefiero audio"), "prefiero audio");
  for (const texto of ["¿Cuál es mi horario?", "código forms", "quiero consultar mi opinión", "Mi opinión: "]) {
    assert.equal(opinionExplicita(texto), null);
  }
});
