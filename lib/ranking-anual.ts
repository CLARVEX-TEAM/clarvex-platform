import { aggregateKpis, aggregateStoreTraffic, type KpiReportItem, type RawKpi } from "@/lib/kpi-report";
import { periodDateKey } from "@/lib/kpi-period";
import { retailMonthBoundsFor } from "@/lib/report-deadlines";
import { hasIndividualCapture } from "@/lib/sales-capture";
import { firstName } from "@/lib/weekly-close";
import { buildWorkingScheduleKeys } from "@/lib/working-days";

export type FilaRanking = RawKpi & { date: Date; salesCapturedAt?: Date | null };
export type HorarioRanking = Parameters<typeof buildWorkingScheduleKeys>[0][number];

export type CifrasRanking = { venta: number; meta: number; tickets: number; piezas: number; trafico: number; dias: number };
export type MesRanking = {
  mes: number;
  inicio: string;
  fin: string;
  cerrado: boolean;
  tienda: CifrasRanking;
  personas: Array<CifrasRanking & { userId: string }>;
};
export type RankingAnual = {
  anio: number;
  desde: string;
  hasta: string;
  personas: Array<{ userId: string; nombre: string; gerencia: boolean; photoUrl: string | null }>;
  meses: MesRanking[];
};

/** Del primer domingo de enero retail al último sábado de diciembre retail. */
export function ventanaDelRanking(anio: number) {
  return {
    desde: retailMonthBoundsFor(new Date(Date.UTC(anio, 0, 15))).start,
    hasta: retailMonthBoundsFor(new Date(Date.UTC(anio, 11, 15))).end
  };
}

const ultimoDia = (filas: FilaRanking[]) =>
  filas.filter((fila) => hasIndividualCapture({
    salesCapturedAt: fila.salesCapturedAt, dailySales: Number(fila.dailySales), transactions: fila.transactions, pieces: fila.pieces
  })).reduce((ultimo, fila) => Math.max(ultimo, fila.date.getTime()), 0);

/**
 * El año de la tienda, mes retail por mes retail, para sumarlo en pantalla por
 * el tramo que se elija. Las sumas salen de `aggregateKpis`, igual que KPIs.
 *
 * ⚠️ Corta en el último día capturado: las metas se cargan por adelantado y sin
 * el corte el mes en curso saldría siempre por debajo.
 *
 * ⚠️ El tráfico de cada quien es el de sus días laborados. Antes de mayo de 2026
 * no había horarios en Clarvex: ahí cuentan los días con meta asignada, que solo
 * se le pone a quien trabaja.
 */
export function construirRankingAnual({ anio, hoy, filas: todas, horarios }: {
  anio: number; hoy: Date; filas: FilaRanking[]; horarios: HorarioRanking[];
}): RankingAnual | null {
  const ventana = ventanaDelRanking(anio);
  const delAnio = todas.filter((fila) => fila.date >= ventana.desde && fila.date <= ventana.hasta && fila.date < hoy);
  const corte = ultimoDia(delAnio);
  if (corte === 0) return null;
  const filas = delAnio.filter((fila) => fila.date.getTime() <= corte);

  const meses: MesRanking[] = [];
  for (let mes = 0; mes < 12; mes += 1) {
    const { start, end } = retailMonthBoundsFor(new Date(Date.UTC(anio, mes, 15)));
    const delMes = filas.filter((fila) => fila.date >= start && fila.date <= end);
    if (delMes.length === 0) continue;

    const laborados = buildWorkingScheduleKeys(horarios.filter((h) => h.date >= start && h.date <= end && h.date.getTime() <= corte));
    const conHorario = new Set(Array.from(laborados, (clave) => clave.slice(0, clave.lastIndexOf(":"))));
    for (const fila of delMes) {
      if (!conHorario.has(fila.userId) && Number(fila.dailyGoal) > 0) laborados.add(`${fila.userId}:${periodDateKey(fila.date)}`);
    }

    const reportes = aggregateKpis(delMes, false, laborados);
    const suma = (campo: (item: KpiReportItem) => number) => reportes.reduce((total, item) => total + campo(item), 0);
    meses.push({
      mes,
      inicio: periodDateKey(start),
      fin: periodDateKey(end.getTime() < corte ? end : new Date(corte)),
      cerrado: end.getTime() <= corte,
      tienda: {
        venta: redondear(suma((item) => item.sales)),
        meta: redondear(suma((item) => item.goal)),
        tickets: suma((item) => item.transactions),
        piezas: suma((item) => item.pieces),
        trafico: aggregateStoreTraffic(delMes) ?? 0,
        dias: new Set(delMes.map((fila) => periodDateKey(fila.date))).size
      },
      personas: reportes.map((item) => ({
        userId: item.userId,
        venta: redondear(item.sales),
        meta: redondear(item.goal),
        tickets: item.transactions,
        piezas: item.pieces,
        trafico: item.traffic ?? 0,
        dias: Array.from(laborados).filter((clave) => clave.startsWith(`${item.userId}:`)).length
      }))
    });
  }

  const personas = new Map(filas.map((fila) => [fila.userId, {
    userId: fila.userId,
    nombre: firstName(fila.user.name),
    gerencia: fila.user.role !== "ASESOR",
    photoUrl: fila.user.photoUrl
  }]));
  return { anio, desde: meses[0]!.inicio, hasta: periodDateKey(new Date(corte)), personas: Array.from(personas.values()), meses };
}

function redondear(valor: number) {
  return Math.round(valor * 100) / 100;
}
