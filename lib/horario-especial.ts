import { monterreyMinutesOfDay, resolveMonterreyDate } from "@/lib/cron-time";

const SAN_AGUSTIN = "clarvex-demo-store";

const hora = (h: number, m = 0) => h * 60 + m;

/** El horario normal de la tienda: entrada 10:30, cierre 21:00. */
const NORMAL = { abre: hora(10, 30), cierra: hora(21) };

type Horario = { abre: number; cierra: number };

/** Los días en que San Agustín abre o cierra a otra hora. Fuera de aquí, lo normal. */
const DIAS: { desde: string; hasta: string; horario: Horario }[] = [
  { desde: "2026-11-13", hasta: "2026-11-17", horario: { ...NORMAL, cierra: hora(22) } },
  { desde: "2026-12-11", hasta: "2026-12-23", horario: { abre: hora(9, 30), cierra: hora(22) } },
  { desde: "2026-12-24", hasta: "2026-12-24", horario: { abre: hora(9), cierra: hora(20) } },
  { desde: "2026-12-25", hasta: "2026-12-25", horario: { abre: hora(12), cierra: hora(21) } },
  { desde: "2026-12-31", hasta: "2026-12-31", horario: { abre: hora(10), cierra: hora(18) } },
  { desde: "2027-01-01", hasta: "2027-01-01", horario: { abre: hora(12), cierra: hora(21) } }
];

/** Minutos después de abrir o de cerrar en que sale cada aviso. */
const AVISOS = {
  arranque: { desde: "abre", minutos: 0 },
  plaza: { desde: "cierra", minutos: 5 },
  diario: { desde: "cierra", minutos: 30 },
  desempeno: { desde: "cierra", minutos: 45 },
  semanal: { desde: "cierra", minutos: 60 }
} as const;

export function horarioDelDia(dateKey: string): Horario {
  return DIAS.find((d) => dateKey >= d.desde && dateKey <= d.hasta)?.horario ?? NORMAL;
}

/**
 * Qué tiendas atiende ESTA corrida del cron. Los días de horario especial el
 * aviso tiene dos corridas: la de siempre, para las demás tiendas, y la
 * recorrida, solo para San Agustín.
 *
 * ⚠️ Cuando el aviso se ADELANTA, la corrida de siempre incluye a todas: quien
 * ya lo recibió queda fuera por su registro de envío, y si la adelantada no
 * corrió, San Agustín no se queda sin él.
 */
export function tiendasParaAviso(
  aviso: keyof typeof AVISOS,
  fecha: ReturnType<typeof resolveMonterreyDate>,
  ahora: Date
): { id: string | { not: string } } | undefined {
  const { desde, minutos } = AVISOS[aviso];
  const habitual = NORMAL[desde] + minutos;
  const especial = horarioDelDia(fecha.dateKey)[desde] + minutos;
  const actual = monterreyMinutesOfDay(ahora);

  // El arranque no se adelanta: a las 10:30 la tienda ya abrió, como en Buen Fin.
  if (especial === habitual || (aviso === "arranque" && especial < habitual)) return undefined;
  if (especial < habitual) return actual < habitual ? { id: SAN_AGUSTIN } : undefined;
  return { id: actual >= especial ? SAN_AGUSTIN : { not: SAN_AGUSTIN } };
}
