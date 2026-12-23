import { semanaRetail } from "@/lib/calendario-retail";

const DAY_MS = 86_400_000;

export type RdvWeek = {
  weekNumber: number;
  weekStart: Date;
  weekEnd: Date;
};

export function reconstructRdvWeek(date: Date): RdvWeek {
  const { numero, inicio, fin } = semanaRetail(date);
  return { weekNumber: numero, weekStart: inicio, weekEnd: fin };
}

export function mergeRdvWeeks(primary: RdvWeek[], legacyDates: Date[]) {
  const weeks = new Map<string, RdvWeek>();
  for (const week of primary) {
    const normalized = fullWeekSpan(week);
    weeks.set(weekKey(normalized), normalized);
  }
  for (const date of legacyDates) {
    const week = reconstructRdvWeek(date);
    if (!weeks.has(weekKey(week))) weeks.set(weekKey(week), week);
  }
  return Array.from(weeks.values()).sort((left, right) => right.weekStart.getTime() - left.weekStart.getTime());
}

/** El número sale de la fecha y no del guardado: hay filas de 2027 escritas como semana 53. */
function fullWeekSpan(week: RdvWeek): RdvWeek {
  return reconstructRdvWeek(week.weekStart);
}

function weekKey(week: RdvWeek) {
  const day = week.weekStart.getUTCDay();
  const monday = new Date(week.weekStart.getTime() + (day === 0 ? 1 : 1 - day) * DAY_MS);
  return monday.toISOString().slice(0, 10);
}
