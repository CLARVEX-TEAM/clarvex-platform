import assert from "node:assert/strict";
import test from "node:test";
import type { AttendanceRecord, ScheduleDay } from "../lib/attendance-view";
import { totalsFor } from "../lib/attendance-view";
import { attendanceMonthRanges, buildAttendanceMonth, type MonthPersonInput } from "../lib/retool-attendance-month";

function person(id: string, extra: Partial<MonthPersonInput> = {}): MonthPersonInput {
  return {
    id, name: id.toUpperCase(), employeeNumber: id, role: "ASESOR", photoUrl: null,
    balanceMinutes: 0, balanceAdjustment: 0, balanceEarned: 0, balanceSpent: 0, balanceSince: null, ...extra
  };
}

function record(userId: string, date: string, extra: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return {
    id: `${userId}-${date}`, userId, date, expectedAt: "10:30", expectedLeaveAt: "21:00",
    arrivedAt: "10:30", leftAt: "21:00", minutesLate: 0, minutesBalance: 0, status: "ON_TIME",
    entryText: null, source: "MANUAL", note: null, ...extra
  };
}

test("agosto de 2026: el retail no es el natural", () => {
  const { natural, retail } = attendanceMonthRanges("2026-08");
  assert.deepEqual(natural, { start: "2026-08-01", end: "2026-08-31" });
  assert.equal(retail.end < natural.end, true, "el 30 de agosto ya es septiembre retail");
});

test("noviembre de 2026 retail va del 1 al 28", () => {
  assert.deepEqual(attendanceMonthRanges("2026-11").retail, { start: "2026-11-01", end: "2026-11-28" });
});

test("los totales que se reportan van por mes RETAIL, no natural", () => {
  // Domingo 30 de agosto: natural sí, retail no. Por natural se pagaría una prima de más.
  const schedules: ScheduleDay[] = ["2026-08-02", "2026-08-09", "2026-08-16", "2026-08-23", "2026-08-30"]
    .map((date) => ({ userId: "a", date, status: "WORKING" }));
  const month = buildAttendanceMonth({ month: "2026-08", people: [person("a")], records: [], schedules });
  assert.equal(month.totals.sundaysWorked, 4);
  assert.equal(month.people[0]?.totals.sundaysWorked, 4);
});

test("da los mismos totales que el cálculo de Escritorio", () => {
  const records = [
    record("a", "2026-11-04", { status: "LATE", arrivedAt: "10:50", minutesLate: 20 }),
    record("a", "2026-11-05", { status: "ABSENT", arrivedAt: null, leftAt: null }),
    record("b", "2026-11-08", { status: "EXCUSED", arrivedAt: "11:30", minutesLate: 60, minutesBalance: -60 })
  ];
  const month = buildAttendanceMonth({ month: "2026-11", people: [person("a"), person("b")], records, schedules: [] });
  assert.deepEqual(month.totals, totalsFor(records));
  assert.equal(month.people[0]?.totals.lates, 1);
  assert.equal(month.people[0]?.totals.absences, 1);
  // 60 minutos tarde es permiso, no retardo.
  assert.equal(month.people[1]?.totals.lates, 0);
});

test("el saldo del mes no baja de cero y el acumulado conserva su signo", () => {
  const month = buildAttendanceMonth({
    month: "2026-11",
    people: [person("a", { balanceMinutes: -90, balanceEarned: 240, balanceSpent: 270, balanceAdjustment: -60 })],
    records: [record("a", "2026-11-04", { status: "EXCUSED", arrivedAt: "11:30", minutesLate: 60, minutesBalance: -60 })],
    schedules: []
  });
  const a = month.people[0];
  assert.equal(a?.monthBalance, 0);
  assert.equal(a?.balanceText, "−1:30");
  assert.equal(a?.earnedText, "4:00");
  assert.equal(a?.spentText, "4:30");
  assert.equal(a?.adjustmentText, "−1:00");
});

test("cada día trae etiqueta, estatus y el porqué del banco de horas", () => {
  const month = buildAttendanceMonth({
    month: "2026-11",
    people: [person("a")],
    records: [record("a", "2026-11-03", { arrivedAt: "09:30", minutesBalance: 60 })],
    schedules: []
  });
  const day = month.people[0]?.days[0];
  assert.equal(day?.label, "mar 3");
  assert.deepEqual(day?.badges, [{ label: "A tiempo", status: "ON_TIME" }]);
  assert.equal(day?.movements[0]?.minutesText, "+1:00");
  assert.match(day?.movements[0]?.text ?? "", /Entró temprano a las 09:30/);
});

test("el conteo con retardo lleva las dos etiquetas", () => {
  const month = buildAttendanceMonth({
    month: "2026-11",
    people: [person("a")],
    records: [record("a", "2026-11-10", { status: "INVENTORY", arrivedAt: "10:47", minutesLate: 17 })],
    schedules: []
  });
  assert.deepEqual(month.people[0]?.days[0]?.badges.map((badge) => badge.status), ["INVENTORY", "LATE"]);
});

test("las incidencias se parten en quincenas del mes natural", () => {
  const records = [
    record("a", "2026-11-05", { status: "ABSENT", arrivedAt: null, leftAt: null }),
    record("a", "2026-11-20", { status: "ABSENT", arrivedAt: null, leftAt: null })
  ];
  const month = buildAttendanceMonth({ month: "2026-11", people: [person("a")], records, schedules: [] });
  assert.deepEqual(month.incidents.q1.map((i) => i.date), ["2026-11-05"]);
  assert.deepEqual(month.incidents.q2.map((i) => i.date), ["2026-11-20"]);
  assert.equal(month.incidents.mes.length, 2);
  assert.equal(month.incidents.q1[0]?.label, "jue 5");
});
