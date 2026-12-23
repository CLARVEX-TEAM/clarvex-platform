import assert from "node:assert/strict";
import test from "node:test";
import { weekGoalPeriodKey } from "../lib/retail-alert-log";

test("weekGoalPeriodKey distingue la misma semana de otro año", () => {
  assert.notEqual(weekGoalPeriodKey("2026-01-04", "2026-01-10"), weekGoalPeriodKey("2027-01-03", "2027-01-09"));
});

test("weekGoalPeriodKey usa el rango de fechas", () => {
  assert.equal(weekGoalPeriodKey("2026-06-29", "2026-07-05"), "week:2026-06-29:2026-07-05");
});
