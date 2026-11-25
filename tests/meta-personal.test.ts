import assert from "node:assert/strict";
import test from "node:test";
import { participaEnCuota, sinMetaPorId } from "../lib/meta-personal";
import { accesosPara } from "../lib/accesos-telefono";

test("la cuota excluye solo a la persona marcada sin meta", () => {
  const equipo = [{ id: "temporal", hasSalesTarget: false }, { id: "asesor", hasSalesTarget: true }, { id: "anterior" }];
  assert.deepEqual(equipo.filter(participaEnCuota).map(p => p.id), ["asesor", "anterior"]);
  assert.deepEqual([...sinMetaPorId(equipo)], ["temporal"]);
});

test("una asesora sin indicadores conserva el acceso a conteos", () => {
  const enlaces = accesosPara("ASESOR", false).map(accion => accion.href);
  assert.ok(enlaces.includes("/conteos"));
  assert.ok(!enlaces.includes("/kpis"));
  assert.ok(accesosPara("ASESOR", true).some(accion => accion.href === "/kpis"));
});
