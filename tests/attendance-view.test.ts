import assert from "node:assert/strict";
import test from "node:test";
import { dayBadges, fortnightOf, hoursMovements, incidentsFor, totalsByUser, totalsFor, type AttendanceRecord } from "../lib/attendance-view";

function record(partial: Partial<AttendanceRecord> & Pick<AttendanceRecord, "date" | "status">): AttendanceRecord {
  return {
    id: `r-${partial.date}-${partial.userId ?? "u1"}`,
    userId: partial.userId ?? "u1",
    expectedAt: "10:30",
    expectedLeaveAt: "21:00",
    arrivedAt: null,
    leftAt: null,
    minutesLate: 0,
    minutesBalance: 0,
    entryText: null,
    source: "APERTURA_XLSX",
    note: null,
    ...partial
  };
}

test("los totales del mes son los que se reportan a nómina", () => {
  const totals = totalsFor([
    record({ date: "2026-07-13", status: "ON_TIME", arrivedAt: "10:35", minutesLate: 5 }),
    record({ date: "2026-07-14", status: "LATE", arrivedAt: "10:45", minutesLate: 15 }),
    record({ date: "2026-07-15", status: "LATE", arrivedAt: "10:50", minutesLate: 20 }),
    record({ date: "2026-07-16", status: "ABSENT" }),
    record({ date: "2026-07-17", status: "REST" })
  ]);

  assert.equal(totals.absences, 1);
  assert.equal(totals.lates, 2);
  assert.equal(totals.minutesLate, 35); // 15 + 20
});

test("prima dominical: solo cuentan los domingos TRABAJADOS", () => {
  const totals = totalsFor([
    record({ date: "2026-07-05", status: "ON_TIME" }), // domingo trabajado
    record({ date: "2026-07-12", status: "LATE" }),    // domingo: llegó tarde, pero trabajó
    record({ date: "2026-07-19", status: "REST" }),    // domingo: descansó → no cuenta
    record({ date: "2026-07-26", status: "ABSENT" }),  // domingo: no se presentó → no cuenta
    record({ date: "2026-07-13", status: "ON_TIME" })  // lunes → no cuenta
  ]);
  assert.equal(totals.sundaysWorked, 2);
});

test("un día a tiempo con minutos negativos (llegó antes) no suma retardo", () => {
  const totals = totalsFor([record({ date: "2026-07-14", status: "ON_TIME", arrivedAt: "08:30", minutesLate: -120 })]);
  assert.equal(totals.lates, 0);
  assert.equal(totals.minutesLate, 0); // no se resta: no existen retardos negativos
});

test("descanso, vacaciones, pago de día y permiso NO son faltas", () => {
  const totals = totalsFor([
    record({ date: "2026-07-13", status: "REST" }),
    record({ date: "2026-07-14", status: "VACATION" }),
    record({ date: "2026-07-15", status: "PAID_DAY" }),
    record({ date: "2026-07-16", status: "INVENTORY" }),
    record({ date: "2026-07-17", status: "EXCUSED" })
  ]);
  assert.equal(totals.absences, 0);
  assert.equal(totals.lates, 0);
});

test("festivo trabajado cuenta; festivo descansado no", () => {
  // 16-sep-2026 (Independencia) y 25-dic-2026 (Navidad) son festivos de ley.
  const totals = totalsFor([
    record({ date: "2026-09-16", status: "ON_TIME" }),  // trabajó el festivo
    record({ date: "2026-12-25", status: "REST" }),     // lo descansó → no cuenta
    record({ date: "2026-09-17", status: "ON_TIME" })   // día normal
  ]);
  assert.equal(totals.holidaysWorked, 1);
});

test("las incidencias salen listas para capturar en Blitz", () => {
  const incidents = incidentsFor([
    record({ date: "2026-07-14", status: "LATE", arrivedAt: "10:45", minutesLate: 15 }),
    record({ date: "2026-07-16", status: "ABSENT" }),
    record({ date: "2026-07-12", status: "ON_TIME" }) // domingo trabajado
  ]);

  // Ordenadas por fecha: el domingo 12 primero.
  assert.deepEqual(incidents.map((incident) => [incident.date, incident.kind]), [
    ["2026-07-12", "DOMINGO"],
    ["2026-07-14", "RETARDO"],
    ["2026-07-16", "FALTA"]
  ]);
  // El retardo trae el detalle ya masticado: no hay que volver a calcular nada.
  assert.match(incidents[1].detail, /10:45.*\+15 min/);
});

test("un día normal no genera ninguna incidencia", () => {
  const incidents = incidentsFor([
    record({ date: "2026-07-14", status: "ON_TIME", arrivedAt: "10:35" }),
    record({ date: "2026-07-15", status: "REST" })
  ]);
  assert.equal(incidents.length, 0);
});

test("la quincena parte el mes en 1-15 y 16-fin", () => {
  assert.equal(fortnightOf("2026-07-01"), 1);
  assert.equal(fortnightOf("2026-07-15"), 1);
  assert.equal(fortnightOf("2026-07-16"), 2);
  assert.equal(fortnightOf("2026-07-31"), 2);
});

// ── Cruce con HORARIOS: recupera el histórico anterior a la asistencia ────────

test("los domingos trabajados salen del HORARIO cuando no hay asistencia", () => {
  // La asistencia arrancó hoy, pero el archivo de horarios tiene meses de
  // historia. Sin cruzarlos, los domingos de julio saldrían en CERO aunque sí
  // se trabajaron — y habría que capturarlos a mano.
  const schedules = [
    { userId: "u1", date: "2026-07-05", status: "WORKING" }, // domingo trabajado
    { userId: "u1", date: "2026-07-12", status: "OFF" },     // domingo de descanso
    { userId: "u1", date: "2026-07-13", status: "WORKING" }  // lunes
  ];
  const totals = totalsFor([], schedules);
  assert.equal(totals.sundaysWorked, 1);
});

test("la ASISTENCIA manda sobre el horario cuando existe", () => {
  // Estaba programado el domingo… pero faltó. No lo trabajó: no hay prima.
  const schedules = [{ userId: "u1", date: "2026-07-05", status: "WORKING" }];
  const records = [record({ userId: "u1", date: "2026-07-05", status: "ABSENT" })];
  assert.equal(totalsFor(records, schedules).sundaysWorked, 0);

  // Y si llegó tarde, sí lo trabajó: cuenta.
  const late = [record({ userId: "u1", date: "2026-07-05", status: "LATE", minutesLate: 15 })];
  assert.equal(totalsFor(late, schedules).sundaysWorked, 1);
});

test("los festivos también salen del horario", () => {
  // 16-sep-2026 (Independencia).
  const schedules = [{ userId: "u1", date: "2026-09-16", status: "WORKING" }];
  assert.equal(totalsFor([], schedules).holidaysWorked, 1);
  // Si lo descansó, no cuenta.
  assert.equal(totalsFor([], [{ userId: "u1", date: "2026-09-16", status: "OFF" }]).holidaysWorked, 0);
});

test("faltas y retardos NO se inventan desde el horario", () => {
  // El horario dice lo PLANEADO; no sabe si la persona llegó. Un día programado
  // sin registro de asistencia no puede convertirse en falta.
  const schedules = [{ userId: "u1", date: "2026-07-13", status: "WORKING" }];
  const totals = totalsFor([], schedules);
  assert.equal(totals.absences, 0);
  assert.equal(totals.lates, 0);
});

test("las incidencias de domingo también se recuperan del horario", () => {
  const incidents = incidentsFor([], [
    { userId: "u1", date: "2026-07-05", status: "WORKING" },
    { userId: "u1", date: "2026-07-12", status: "OFF" }
  ]);
  assert.deepEqual(incidents.map((i) => [i.date, i.kind]), [["2026-07-05", "DOMINGO"]]);
});

test("los totales se separan por colaborador", () => {
  const byUser = totalsByUser([
    record({ userId: "itzel", date: "2026-07-13", status: "LATE", minutesLate: 15 }),
    record({ userId: "itzel", date: "2026-07-14", status: "ABSENT" }),
    record({ userId: "jazmin", date: "2026-07-13", status: "ON_TIME" })
  ]);

  assert.equal(byUser.get("itzel")?.absences, 1);
  assert.equal(byUser.get("itzel")?.lates, 1);
  assert.equal(byUser.get("jazmin")?.absences, 0);
  assert.equal(byUser.get("jazmin")?.lates, 0);
});

test("el conteo con retardo lleva las DOS etiquetas", () => {
  // El estatus guardado sigue siendo INVENTORY, así que con una sola etiqueta el
  // retardo del 4-ago no se veía en la fila del día aunque ya contara en el mes.
  const conteoTarde = dayBadges(record({ date: "2026-08-04", status: "INVENTORY", arrivedAt: "10:47", minutesLate: 17 }));
  assert.deepEqual(conteoTarde.map((b) => b.label), ["Conteo", "Retardo"]);

  // Conteo dentro de tolerancia: una sola.
  const conteoPuntual = dayBadges(record({ date: "2026-08-04", status: "INVENTORY", arrivedAt: "10:37", minutesLate: 7 }));
  assert.deepEqual(conteoPuntual.map((b) => b.label), ["Conteo"]);

  // Conteo pasado el corte: es jornada acordada, no retardo.
  const conteoAcordado = dayBadges(record({ date: "2026-08-04", status: "INVENTORY", arrivedAt: "13:00", minutesLate: 150 }));
  assert.deepEqual(conteoAcordado.map((b) => b.label), ["Conteo"]);

  // Un retardo normal no se duplica.
  const retardo = dayBadges(record({ date: "2026-08-03", status: "LATE", arrivedAt: "10:56", minutesLate: 26 }));
  assert.deepEqual(retardo.map((b) => b.label), ["Retardo"]);
});

test("hoursMovements explica el movimiento del banco en palabras", () => {
  const base = { id: "1", userId: "u", date: "2026-07-16", minutesLate: 0, minutesBalance: 0, entryText: null, source: "APERTURA_XLSX", note: null, expectedAt: "10:30", expectedLeaveAt: "21:00" };
  // Permiso: entró a la 1 → −2:30
  const tarde = hoursMovements({ ...base, status: "EXCUSED", arrivedAt: "13:00", leftAt: null });
  assert.equal(tarde.length, 1);
  assert.equal(tarde[0].minutes, -150);
  assert.match(tarde[0].text, /Entró tarde a las 13:00/);
  // Salió a las 7 → −2:00
  const salida = hoursMovements({ ...base, status: "ON_TIME", arrivedAt: "10:37", leftAt: "19:00" });
  assert.equal(salida[0].minutes, -120);
  assert.match(salida[0].text, /Salió temprano a las 19:00/);
  // Descanso trabajado
  const descanso = hoursMovements({ ...base, status: "REST", arrivedAt: "08:00", leftAt: "10:30" });
  assert.match(descanso[0].text, /Trabajó en su descanso/);
  const larga = hoursMovements({ ...base, status: "ON_TIME", arrivedAt: "09:30", leftAt: "22:00", expectedAt: "09:30", expectedLeaveAt: "22:00" });
  assert.deepEqual(larga, [{ minutes: 120, text: "Jornada larga (09:30–22:00)" }]);
});
