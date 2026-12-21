import assert from "node:assert/strict";
import test from "node:test";
import { lineasDeGerencia } from "../lib/comision-gerencia";
import type { CommissionRule, Role } from "../lib/types";

function regla(role: Role, min: number, max: number | null, pct: number): CommissionRule {
  return { id: `${role}-${min}`, storeId: "s", role, minSales: 0, minAchievement: min, maxAchievement: max, commissionPercent: pct, active: true };
}

const reglas: CommissionRule[] = [
  regla("GERENTE", 0, 99.99, 1.25), regla("GERENTE", 100, 114.99, 1.56), regla("GERENTE", 115, null, 1.87),
  regla("SUBGERENTE", 0, 99.99, 0.93), regla("SUBGERENTE", 100, 114.99, 1.16), regla("SUBGERENTE", 115, null, 1.39),
  regla("ASESOR", 0, 99.99, 1.53)
];

test("cada puesto de gerencia comisiona sobre la venta de la tienda con su porcentaje", () => {
  const tienda = { sales: 110_000, goal: 115_000, commissionMinimum: 100_000 };
  const lineas = lineasDeGerencia(tienda, [
    { id: "a", name: "ADRIAN", role: "SUBGERENTE", photoUrl: null },
    { id: "i", name: "ITZEL", role: "GERENTE", photoUrl: null },
    { id: "x", name: "JAZMIN", role: "ASESOR", photoUrl: null }
  ], reglas);

  assert.deepEqual(lineas.map((l) => [l.name, l.role, l.percent]), [["ITZEL", "GERENTE", 1.56], ["ADRIAN", "SUBGERENTE", 1.16]]);
  assert.equal(lineas[0].commission, 110_000 * 0.0156);
  assert.equal(lineas[0].sales, 110_000, "la venta es la de la tienda, no la personal");
});

test("sin mínimo ni meta no inventa comisión", () => {
  const lineas = lineasDeGerencia({ sales: 5_000, goal: 0, commissionMinimum: null }, [{ id: "i", name: "ITZEL", role: "GERENTE", photoUrl: null }], reglas);
  assert.equal(lineas[0].hasMinimum, false);
  assert.equal(lineas[0].commission, 0);
});
