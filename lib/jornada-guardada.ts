import { shiftSummary } from "@/lib/my-day";
import type { DiaSiguiente } from "@/components/my-day/DiasSiguientes";

type Turno = { status: string; start: string | null; end: string | null };
type Copia = {
  date: string;
  shift: (Turno & { zone: string | null; summary: string }) | null;
  uniform: { top: string; bottom: string; note: string | null } | null;
  manana?: { diaSemana: number; turno: Turno | null; uniforme: { top: string; bottom: string } | null; siguientes?: DiaSiguiente[] } | null;
  attendance: unknown;
  performance: { captured?: boolean; sales: number; goal: number; progress: number; transactions: number; pieces: number };
  tienda?: unknown;
  metaTienda?: number;
  origenVenta?: string | null;
  plan: unknown;
};

const masDias = (fecha: string, dias: number) => new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);

/**
 * La última jornada guardada, puesta en el día de HOY.
 *
 * ⚠️ **Sin esto, sin señal se leía «Venta de hoy» sobre la venta de ayer** y
 * «Entras en 2 h» con el turno de ayer. Se quita todo lo que solo vale para su
 * día y el turno se toma de los que ya venían adelantados.
 */
export function jornadaDeHoy<T extends Copia>(copia: T, hoy: string): T {
  if (copia.date === hoy) return copia;
  const turnos = new Map<string, Turno | null>([
    [masDias(copia.date, 1), copia.manana?.turno ?? null],
    ...(copia.manana?.siguientes ?? []).map((dia) => [dia.fecha, dia.turno] as const)
  ]);
  const turno = turnos.get(hoy) ?? null;
  const shift = turno ? { ...turno, zone: null } : null;
  const uniforme = hoy === masDias(copia.date, 1) ? copia.manana?.uniforme ?? null : null;
  const manana = masDias(hoy, 1);
  return {
    ...copia,
    date: hoy,
    shift: shift ? { ...shift, summary: shiftSummary(shift) } : null,
    uniform: uniforme ? { ...uniforme, note: null } : null,
    manana: {
      diaSemana: new Date(`${manana}T00:00:00Z`).getUTCDay(),
      turno: turnos.get(manana) ?? null,
      uniforme: null,
      siguientes: [2, 3].map((dias) => masDias(hoy, dias)).filter((fecha) => turnos.has(fecha)).map((fecha) => ({ fecha, turno: turnos.get(fecha) ?? null }))
    },
    attendance: null,
    performance: { captured: false, sales: 0, goal: 0, progress: 0, transactions: 0, pieces: 0 },
    tienda: null,
    metaTienda: undefined,
    origenVenta: null,
    plan: null
  };
}
