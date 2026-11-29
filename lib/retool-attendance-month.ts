import type { AttendanceStatus } from "@/lib/attendance";
import {
  balanceOf, dayBadges, dayLabel, fortnightOf, hoursMovements, incidentsFor, isSunday, STATUS_LABEL,
  totalsFor, type AttendanceRecord, type AttendanceTotals, type Incident, type ScheduleDay
} from "@/lib/attendance-view";
import { formatBalance } from "@/lib/hours-balance";
import { retailMonthBoundsFor } from "@/lib/report-deadlines";

/**
 * El mes de asistencia tal como lo ve Escritorio, ya calculado para Retool.
 *
 * ⚠️ Retool NO recalcula nada de esto: solo lo pinta. Faltas, retardos, domingos,
 * festivos y el banco de horas van a nómina, y dos cálculos del mismo dato
 * acaban diciendo cosas distintas —ya pasó con los domingos del mes natural
 * contra el retail—. Todo sale de `lib/attendance-view`, el mismo que usa la
 * pantalla de Escritorio, así que un arreglo allá llega aquí solo.
 *
 * Puro a propósito: la ruta lee la base y esto decide. Así se prueba sin Prisma.
 */

export type DateRange = { start: string; end: string };

/**
 * Los dos rangos de un mes, con el fin INCLUSIVO ("YYYY-MM-DD").
 *
 * ⚠️ No son el mismo periodo y la diferencia va a nómina: agosto de 2026
 * natural trae cinco domingos y el retail cuatro, porque el 30 ya es septiembre
 * retail. Los totales que se reportan van por RETAIL; el día a día y el «mes»
 * del banco de horas se leen por mes NATURAL, que es como lo lee una persona.
 *
 * El día 15 siempre cae dentro de su mes retail: estos empiezan entre el 28 del
 * mes anterior y el 5, y terminan entre el 27 y el 3 del siguiente.
 */
export function attendanceMonthRanges(month: string): { natural: DateRange; retail: DateRange } {
  const [year, monthNumber] = month.split("-").map(Number);
  const naturalStart = new Date(Date.UTC(year, monthNumber - 1, 1));
  const naturalEnd = new Date(Date.UTC(year, monthNumber, 0));
  const bounds = retailMonthBoundsFor(new Date(Date.UTC(year, monthNumber - 1, 15)));
  const key = (date: Date) => date.toISOString().slice(0, 10);
  return {
    natural: { start: key(naturalStart), end: key(naturalEnd) },
    retail: { start: key(bounds.start), end: key(bounds.end) }
  };
}

export type MonthPersonInput = {
  id: string;
  name: string;
  employeeNumber: string;
  role: string;
  /** Ya firmada: R2 es privado. */
  photoUrl: string | null;
  balanceMinutes: number;
  balanceAdjustment: number;
  balanceEarned: number;
  balanceSpent: number;
  /** "YYYY-MM-DD" o null si no hay corte. */
  balanceSince: string | null;
};

export type MonthBadge = { label: string; status: AttendanceStatus };
export type MonthMovement = { minutes: number; minutesText: string; text: string };

export type MonthDay = {
  date: string;
  label: string;
  sunday: boolean;
  badges: MonthBadge[];
  arrivedAt: string | null;
  minutesLate: number;
  leftAt: string | null;
  movements: MonthMovement[];
  note: string | null;
};

export type MonthPerson = MonthPersonInput & {
  /** Totales del mes RETAIL: lo que se reporta. */
  totals: AttendanceTotals;
  /** Saldo del mes natural, nunca negativo (el descuento ya vive en el acumulado). */
  monthBalance: number;
  monthBalanceText: string;
  balanceText: string;
  adjustmentText: string;
  earnedText: string;
  spentText: string;
  /** Mes natural, en orden. */
  days: MonthDay[];
};

export type MonthIncident = Incident & { label: string };

export type AttendanceMonth = {
  month: string;
  title: string;
  naturalRange: DateRange;
  retailRange: DateRange;
  totals: AttendanceTotals;
  people: MonthPerson[];
  incidents: { q1: MonthIncident[]; q2: MonthIncident[]; mes: MonthIncident[] };
};

function within(date: string, range: DateRange): boolean {
  return date >= range.start && date <= range.end;
}

/** Sin signo para «ganadas» y «usadas»: el texto ya dice hacia dónde van. */
function magnitude(minutes: number): string {
  return formatBalance(Math.abs(minutes)).slice(1);
}

export function monthTitle(month: string): string {
  const label = new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function toDay(record: AttendanceRecord): MonthDay {
  return {
    date: record.date,
    label: dayLabel(record.date),
    sunday: isSunday(record.date),
    // dayBadges da clases de color de Escritorio; Retool pinta con sus tokens,
    // así que se manda el estatus y no la clase.
    badges: dayBadges(record).map((badge) => ({
      label: badge.label,
      status: badge.label === STATUS_LABEL.LATE ? "LATE" : record.status
    })),
    arrivedAt: record.arrivedAt,
    minutesLate: record.minutesLate,
    leftAt: record.leftAt,
    movements: hoursMovements(record).map((movement) => ({
      minutes: movement.minutes,
      minutesText: formatBalance(movement.minutes),
      text: movement.text
    })),
    note: record.note
  };
}

export function buildAttendanceMonth(input: {
  month: string;
  people: MonthPersonInput[];
  records: AttendanceRecord[];
  schedules: ScheduleDay[];
}): AttendanceMonth {
  const { natural, retail } = attendanceMonthRanges(input.month);
  const retailRecords = input.records.filter((record) => within(record.date, retail));
  const retailSchedules = input.schedules.filter((day) => within(day.date, retail));
  const naturalRecords = input.records
    .filter((record) => within(record.date, natural))
    .sort((a, b) => a.date.localeCompare(b.date));
  const naturalSchedules = input.schedules.filter((day) => within(day.date, natural));

  const fortnight = (half: 1 | 2): MonthIncident[] => label(incidentsFor(
    naturalRecords.filter((record) => fortnightOf(record.date) === half),
    naturalSchedules.filter((day) => fortnightOf(day.date) === half)
  ));

  return {
    month: input.month,
    title: monthTitle(input.month),
    naturalRange: natural,
    retailRange: retail,
    totals: totalsFor(retailRecords, retailSchedules),
    people: input.people.map((person) => {
      const own = naturalRecords.filter((record) => record.userId === person.id);
      const monthBalance = Math.max(0, balanceOf(own));
      return {
        ...person,
        totals: totalsFor(
          retailRecords.filter((record) => record.userId === person.id),
          retailSchedules.filter((day) => day.userId === person.id)
        ),
        monthBalance,
        monthBalanceText: formatBalance(monthBalance),
        balanceText: formatBalance(person.balanceMinutes),
        adjustmentText: formatBalance(person.balanceAdjustment),
        earnedText: magnitude(person.balanceEarned),
        spentText: magnitude(person.balanceSpent),
        days: own.map(toDay)
      };
    }),
    incidents: {
      q1: fortnight(1),
      q2: fortnight(2),
      mes: label(incidentsFor(retailRecords, retailSchedules))
    }
  };
}

function label(incidents: Incident[]): MonthIncident[] {
  return incidents.map((incident) => ({ ...incident, label: dayLabel(incident.date) }));
}
