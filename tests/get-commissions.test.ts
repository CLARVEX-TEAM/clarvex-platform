import assert from "node:assert/strict";
import test from "node:test";
import { buildCommissionPerson } from "../lib/commission-read";
import { retoolManagerSession } from "../lib/retool-session";
import { computeReceiptLine } from "../lib/kpi-view";
import type { CommissionRule } from "../lib/types";

const advisorRules: CommissionRule[] = [
  { id: "v1", storeId: "store", role: "ASESOR", minSales: 0, maxSales: null, minAchievement: 0, maxAchievement: 99.99, commissionPercent: 1.53, active: true },
  { id: "v2", storeId: "store", role: "ASESOR", minSales: 0, maxSales: null, minAchievement: 100, maxAchievement: 114.99, commissionPercent: 1.91, active: true },
  { id: "v3", storeId: "store", role: "ASESOR", minSales: 0, maxSales: null, minAchievement: 115, maxAchievement: null, commissionPercent: 2.29, active: true }
];

const managerRules: CommissionRule[] = [
  { id: "g1", storeId: "store", role: "SUBGERENTE", minSales: 0, maxSales: null, minAchievement: 0, maxAchievement: 99.99, commissionPercent: 0.93, active: true },
  { id: "g2", storeId: "store", role: "SUBGERENTE", minSales: 0, maxSales: null, minAchievement: 100, maxAchievement: 114.99, commissionPercent: 1.16, active: true },
  { id: "g3", storeId: "store", role: "SUBGERENTE", minSales: 0, maxSales: null, minAchievement: 115, maxAchievement: null, commissionPercent: 1.39, active: true }
];

test("buildCommissionPerson: asesor usa venta÷mínimo y bracket correcto", () => {
  const person = buildCommissionPerson(
    { userId: "a1", userName: "Waira", role: "ASESOR", sales: 11000, goal: 11500, commissionMinimum: 10000 },
    advisorRules,
    "ASESOR"
  );
  assert.equal(person.hasMinimum, true);
  assert.equal(person.minimum, 10000);
  assert.equal(person.achievementVsMinimum, 110);
  assert.equal(person.commissionPercent, 1.91);
  assert.equal(person.commissionAmount, 210.1);
  assert.equal(person.nextBracket?.atTop, false);
  assert.equal(person.nextBracket?.nextPercent, 2.29);
});

test("buildCommissionPerson: sin mínimo sincronizado deriva meta÷1.15", () => {
  const person = buildCommissionPerson(
    { userId: "a1", userName: "Waira", role: "ASESOR", sales: 10000, goal: 11500, commissionMinimum: null },
    advisorRules,
    "ASESOR"
  );
  assert.equal(person.minimum, 10000);
  assert.equal(person.achievementVsMinimum, 100);
  assert.equal(person.commissionPercent, 1.91);
});

test("buildCommissionPerson: subgerente usa reglas de su rol sobre venta de tienda", () => {
  const person = buildCommissionPerson(
    { userId: "store", userName: "Tienda", role: "GERENTE", sales: 200000, goal: 230000, commissionMinimum: 200000 },
    managerRules,
    "SUBGERENTE"
  );
  assert.equal(person.role, "SUBGERENTE");
  assert.equal(person.achievementVsMinimum, 100);
  assert.equal(person.commissionPercent, 1.16);
  assert.equal(person.commissionAmount, 2320);
});

test("Retool calcula noviembre con el puesto real y la venta total de tienda", () => {
  const person = buildCommissionPerson(
    { userId: "store", userName: "Tienda", role: "GERENTE", sales: 1_516_200.74, goal: 1_865_007.46, commissionMinimum: null },
    managerRules,
    "SUBGERENTE",
    "MINIMO"
  );
  assert.equal(person.minimum, 1_621_745.62);
  assert.equal(person.commissionPercent, 0.93);
  assert.equal(person.commissionAmount, 14_100.67);
});

test("la sesión Retool conserva el puesto de gerencia identificado", () => {
  assert.equal(retoolManagerSession("store", "persona@correo.com", "SUBGERENTE").role, "SUBGERENTE");
  assert.equal(retoolManagerSession("store", "gerencia@correo.com").role, "GERENTE");
});

test("el recibo conserva la meta para mostrar cuánto falta", () => {
  const receipt = computeReceiptLine({ userName: "Tienda", sales: 650, goal: 1000, commissionMinimum: 800 }, "SUBGERENTE", managerRules);
  assert.equal(receipt.goal, 1000);
  assert.equal(receipt.minimum, 800);
});

test("el recibo de GUESS paga lo mismo que la pestaña Comisión", () => {
  const guess: CommissionRule[] = [
    { id: "f", storeId: "store", role: "ASESOR", minSales: 0, maxSales: null, minAchievement: 90, maxAchievement: 94.99, commissionPercent: 0, payoutType: "FIXED", fixedAmount: 2649, fixedAmountHigh: null, active: true },
    { id: "p", storeId: "store", role: "ASESOR", minSales: 0, maxSales: null, minAchievement: 100, maxAchievement: null, commissionPercent: 2.025, payoutType: "PERCENT", active: true }
  ];
  const item = { userId: "u", userName: "Ana", role: "ASESOR" as const, sales: 90_000, goal: 100_000, commissionMinimum: 87_000 };
  const recibo = computeReceiptLine(item, "ASESOR", guess, "META");
  assert.equal(recibo.commission, 2649);
  assert.equal(recibo.commission, buildCommissionPerson(item, guess, "ASESOR", "META").commissionAmount);
  assert.equal(recibo.referenceLabel, "Meta");
  assert.equal(recibo.levelLabel, "$2,649");
});
