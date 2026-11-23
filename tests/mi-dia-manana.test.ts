import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Manana, type MananaDatos } from "../components/my-day/Manana";

function tarjeta(turno: MananaDatos["turno"]) {
  return renderToStaticMarkup(createElement(Manana, {
    datos: { diaSemana: 2, turno, uniforme: { top: "Azul", bottom: "Mezclilla" } }
  }));
}

test("el conteo del martes muestra la jornada, sus horas y el uniforme", () => {
  const html = tarjeta({ status: "INVENTORY", start: "10:30", end: "21:00" });
  assert.match(html, /Conteo/);
  assert.match(html, /10:30.*21:00/);
  assert.match(html, /Uniforme/);
  assert.doesNotMatch(html, /Descansas/);
});

test("un conteo sin horas sigue siendo una jornada de conteo", () => {
  const html = tarjeta({ status: "INVENTORY", start: null, end: null });
  assert.match(html, /Conteo/);
  assert.match(html, /Sin hora capturada/);
});

test("la tarjeta distingue descanso, turno ordinario y horario sin capturar", () => {
  const descanso = tarjeta({ status: "OFF", start: null, end: null });
  assert.match(descanso, /Descansas/);
  assert.doesNotMatch(descanso, /Uniforme/);
  const jornada = tarjeta({ status: "WORKING", start: "09:00", end: "17:00" });
  assert.match(jornada, /09:00.*17:00/);
  assert.doesNotMatch(jornada, /Conteo|Descansas/);
  assert.equal(tarjeta(null), "");
});
