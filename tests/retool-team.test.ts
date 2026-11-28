import assert from "node:assert/strict";
import test from "node:test";
import { laborProfileData } from "../lib/labor-profile-data";
import { teamAchievement, teamWeekStart } from "../lib/retool-team";

test("el alcance de Equipo conserva la ausencia de dato", () => {
  assert.equal(teamAchievement(null, 100), null);
  assert.equal(teamAchievement(20, 0), null);
  assert.equal(teamAchievement(0, 100), 0);
  assert.equal(teamAchievement(125.5, 100), 125.5);
});

test("la semana de Equipo empieza en domingo UTC", () => {
  assert.equal(teamWeekStart("2026-11-27").toISOString().slice(0, 10), "2026-11-22");
});

test("los datos laborales convierten fechas sin inventar cambios", () => {
  assert.deepEqual(laborProfileData({ birthDate: "2000-01-02", hireDate: null, hoursOwed: 3.5 }, 4), {
    birthDate: new Date("2000-01-02T00:00:00.000Z"),
    hireDate: null,
    hoursOwed: 3.5
  });
});

test("guardar la misma base de vacaciones no reinicia el corte", () => {
  const now = new Date("2026-11-27T12:00:00.000Z");
  assert.deepEqual(laborProfileData({ vacationDays: 4 }, 4, now), { vacationDays: 4 });
});

test("cambiar la base de vacaciones reinicia el corte una sola vez", () => {
  const now = new Date("2026-11-27T12:00:00.000Z");
  assert.deepEqual(laborProfileData({ vacationDays: 5, paidDays: 2 }, 4, now), {
    vacationDays: 5,
    vacationBaselineAt: now,
    paidDays: 2
  });
});
