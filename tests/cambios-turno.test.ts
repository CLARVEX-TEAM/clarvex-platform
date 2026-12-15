import assert from "node:assert/strict";
import test from "node:test";
import { cambiosDeHorario, cambiosPorDia } from "@/lib/cambios-turno";
const date = new Date("2026-11-24T00:00:00Z");
const descanso = ["OFF", null, null];
const conteo = ["INVENTORY", "08:00", "16:00"];
const laborando = ["WORKING", "10:00", "18:00"];
test("la actualización del martes conserva el antes y el último turno de conteo", () => {
  const resumen = cambiosDeHorario([{ date, antes: descanso, despues: laborando }, { date, antes: laborando, despues: conteo }]);
  assert.equal(resumen.length, 1);
  assert.match(resumen[0], /martes.*24.*Descanso → Conteo · 08:00 – 16:00/);
});
test("volver al horario de partida antes del aviso no genera una diferencia", () => {
  const filas = [{ date, antes: descanso, despues: conteo }, { date, antes: conteo, despues: descanso }];
  assert.deepEqual(cambiosDeHorario(filas), []);
  assert.match(cambiosDeHorario(filas, "ultimoPorDia")[0], /Conteo · 08:00 – 16:00 → Descanso/);
});

test("poner hora a un día sin hora no se presenta como un cambio", () => {
  const sinHora = ["WORKING", null, null];
  const martes = new Date("2026-12-22T00:00:00Z");
  assert.deepEqual(cambiosPorDia([
    { date: martes, antes: sinHora, despues: laborando },
    { date, antes: conteo, despues: descanso }
  ]), [
    { dia: "2026-11-24", antes: "Conteo · 08:00 – 16:00", ahora: "Descanso" },
    { dia: "2026-12-22", antes: null, ahora: "10:00 – 18:00" }
  ]);
});
