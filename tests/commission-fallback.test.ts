import assert from "node:assert/strict";
import test from "node:test";
import { withAccruedCommission } from "../lib/commission-fallback";
import type { CommissionRule } from "../lib/types";

const rules: CommissionRule[] = [{
  id: "r1",
  storeId: "store",
  role: "GERENTE",
  minSales: 0,
  maxSales: null,
  minAchievement: 0,
  maxAchievement: 99.99,
  commissionPercent: 1.25,
  active: true,
  payoutType: "PERCENT",
  fixedAmount: null,
  fixedAmountHigh: null
}, {
  id: "r2",
  storeId: "store",
  role: "GERENTE",
  minSales: 0,
  maxSales: null,
  minAchievement: 100,
  maxAchievement: 114.99,
  commissionPercent: 1.56,
  active: true,
  payoutType: "PERCENT",
  fixedAmount: null,
  fixedAmountHigh: null
}];

test("calcula comisión cuando los campos almacenados son cero", () => {
  const result = withAccruedCommission({
    sales: 1_516_200.74,
    goal: 1_865_007.46,
    commissionMinimum: null,
    commissionAmount: 0,
    commissionPercent: 0,
    role: "GERENTE"
  }, rules, "MINIMO");
  assert.equal(result.commissionAmount, 18_952.51);
  assert.equal(result.commissionPercent, 1.25);
});

test("conserva importes ya calculados", () => {
  const result = withAccruedCommission({
    sales: 100,
    goal: 100,
    commissionMinimum: null,
    commissionAmount: 12,
    commissionPercent: 1.5,
    role: "GERENTE"
  }, rules, "MINIMO");
  assert.equal(result.commissionAmount, 12);
  assert.equal(result.commissionPercent, 1.5);
});

test("un bracket fijo conserva su importe y no inventa porcentaje", () => {
  const fixedRules: CommissionRule[] = [{ ...rules[0]!, payoutType: "FIXED", fixedAmount: 10_619, commissionPercent: 0 }];
  const result = withAccruedCommission({
    sales: 90_000,
    goal: 100_000,
    commissionMinimum: null,
    commissionAmount: 0,
    commissionPercent: 0,
    role: "GERENTE"
  }, fixedRules, "META");
  assert.equal(result.commissionAmount, 10_619);
  assert.equal(result.commissionPercent, 0);
});
