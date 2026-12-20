import type { KpiCaptureEntry, TrafficCaptureEntry } from "./kpi-capture-entry";
import { matchPosRows, type PosCapture, type PosPerson } from "./pos-productivity";

/**
 * Ventas del día leídas del informe «CSL» de Power BI, cada media hora.
 *
 * Las lee OpenBot con el botón en «Natural» y el día de hoy elegido, y las deja
 * en un JSON que `scripts/ventas-powerbi.ts` aplica en el servidor. Aquí solo se
 * DECIDE —sin Prisma— para poder probarlo.
 *
 * Comprobado el 20 de diciembre de 2026 contra el corte del POS del 19: venta,
 * tickets y piezas de cada persona cuadran al peso y SIN IVA.
 *
 * ⚠️ Es una lectura PROVISIONAL. El corte del POS de la noche manda: si el día
 * ya tiene `PosCorte`, esto no escribe nada. Power BI enseña la venta sin
 * centavos; el POS los pone exactos.
 *
 * ⚠️ «EMPLOYEE DEFAULT» son devoluciones que no se cargan a nadie. El POS no
 * las reparte por persona, así que aquí tampoco: se ignoran.
 *
 * ⚠️ Capturar KPIs SIN meta la deja en cero (`toNumber` convierte lo ausente en
 * 0). Por eso cada fila viaja con la meta que la persona ya tenía ese día.
 */

export type FilaPowerBi = {
  employee: string;
  sales: string | number;
  transaction: string | number;
  quantity: string | number;
};

export type LecturaPowerBi = {
  storeId: string;
  date: string;
  rows: FilaPowerBi[];
  traffic?: string | number | null;
};

export type PlanPowerBi = {
  entries: KpiCaptureEntry[];
  traffic: TrafficCaptureEntry[];
  avisos: string[];
};

const IGNORADAS = new Set(["EMPLOYEE DEFAULT", "TOTAL"]);

/**
 * Número como lo pinta Power BI en español: «$1.165.983», «($2.171)»,
 * «1.130», «$1.049,01». El punto es de miles y la coma de decimales; los
 * paréntesis, negativo.
 */
export function numeroPowerBi(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  let texto = raw.trim();
  if (!texto) return null;
  let signo = 1;
  if (/^\(.*\)$/.test(texto)) {
    signo = -1;
    texto = texto.slice(1, -1);
  }
  if (texto.startsWith("-")) {
    signo = -signo;
    texto = texto.slice(1);
  }
  texto = texto.replace(/[$\s]/g, "").replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(texto)) return null;
  return signo * Number(texto);
}

const normalizar = (nombre: string) =>
  nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();

export function planPowerBi(
  lectura: LecturaPowerBi,
  people: PosPerson[],
  metas: Map<string, number>
): PlanPowerBi {
  const avisos: string[] = [];
  const capturas: PosCapture[] = [];

  for (const fila of lectura.rows) {
    const nombre = String(fila.employee ?? "").trim();
    if (!nombre || IGNORADAS.has(normalizar(nombre))) continue;
    const dailySales = numeroPowerBi(fila.sales);
    const transactions = numeroPowerBi(fila.transaction);
    const pieces = numeroPowerBi(fila.quantity);
    if (dailySales === null || transactions === null || pieces === null) {
      avisos.push(`${nombre}: cifras ilegibles, no se guardó.`);
      continue;
    }
    // Un ticket o pieza negativa es una devolución sin venta que la compense.
    // La venta sí puede ir en rojo; tickets y piezas no significan nada así.
    capturas.push({
      name: nombre,
      dailySales,
      transactions: Math.max(0, transactions),
      pieces: Math.max(0, pieces),
      grossSales: null,
      discountAmount: null
    });
  }

  const { matched, unmatched, ambiguous } = matchPosRows(capturas, people);
  for (const nombre of unmatched) avisos.push(`${nombre}: no se encontró en la plantilla.`);
  for (const caso of ambiguous) {
    avisos.push(`${caso.name}: coincide con ${caso.candidates.join(" y ")}; no se asignó.`);
  }

  // Dos filas de Power BI sobre la misma persona se suman: pasa cuando el
  // informe parte a alguien en dos nombres. Elegir una perdería la otra.
  const porPersona = new Map<string, { dailySales: number; transactions: number; pieces: number }>();
  for (const { row, user } of matched) {
    const previo = porPersona.get(user.employeeNumber) ?? { dailySales: 0, transactions: 0, pieces: 0 };
    porPersona.set(user.employeeNumber, {
      dailySales: previo.dailySales + row.dailySales,
      transactions: previo.transactions + row.transactions,
      pieces: previo.pieces + row.pieces
    });
  }

  const entries: KpiCaptureEntry[] = [];
  for (const [employeeNumber, cifras] of porPersona) {
    entries.push({
      employeeNumber,
      date: lectura.date,
      dailyGoal: metas.get(employeeNumber) ?? 0,
      dailySales: cifras.dailySales,
      transactions: cifras.transactions,
      pieces: cifras.pieces
    });
  }

  const traffic: TrafficCaptureEntry[] = [];
  const trafico = numeroPowerBi(lectura.traffic ?? null);
  if (trafico !== null && trafico > 0) traffic.push({ date: lectura.date, value: trafico });

  return { entries, traffic, avisos };
}
