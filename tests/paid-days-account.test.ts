import assert from "node:assert/strict";
import test from "node:test";

(process.env as Record<string, string>).NODE_ENV = "test";
(process.env as Record<string, string>).ALLOW_INTEGRATION_TEST_DATABASE = "true";
(process.env as Record<string, string>).TEST_DATABASE_URL = "postgresql://clarvex:PASSWORD@localhost:5432/clarvex_test?schema=public";
(process.env as Record<string, string>).MOCK_EXTERNAL_SERVICES = "true";

const HOY = new Date("2026-08-19T00:00:00.000Z");
const CORTE = new Date("2026-08-01T00:00:00.000Z");

(globalThis as { prisma?: unknown }).prisma = {
  user: {
    findMany: async () => [{ id: "sophia", paidDays: 2, paidDaysBaselineAt: CORTE, isSeasonal: true }]
  },
  schedule: {
    findMany: async () => []
  }
};

const { paidDaysBalances } = require("../lib/paid-days-account") as typeof import("../lib/paid-days-account");

test("temporada no suma lo ganado y conserva su saldo manual", async () => {
  const balances = await paidDaysBalances(["sophia"], HOY);
  assert.equal(balances.get("sophia")?.earned, 0);
  assert.equal(balances.get("sophia")?.available, 2);
});
