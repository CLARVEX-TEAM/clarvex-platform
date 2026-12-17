import { countsAsAbsence, countsAsLate, type AttendanceStatus } from "@/lib/attendance";
import { aggregateKpis, type RawKpi } from "@/lib/kpi-report";
import { retailMonthBoundsFor } from "@/lib/report-deadlines";
import { hasIndividualCapture } from "@/lib/sales-capture";

/**
 * Clarvex Wrapped: el año de UNA persona, en pantallas tipo historia. Sin Prisma
 * a propósito, para poder probarlo.
 *
 * ⚠️ Un dato que falta NO se rellena: su campo sale `null` y esa pantalla no se
 * enseña. Un cero se leería como «no vendiste», y no es lo mismo que «no hay
 * datos». Por lo mismo viaja `desde`: si la captura empezó a medio año, el total
 * no es el del año completo y la pantalla lo dice.
 *
 * ⚠️ Del resto del equipo solo sale el LUGAR y entre cuántos. Un asesor no ve la
 * venta ni la meta de sus compañeros, tampoco aquí.
 */

const DIA_MS = 86_400_000;
/** Por debajo de esto, un mes no se compara con el del año anterior. */
export const DIAS_MINIMOS_MES = 12;
/** Para entrar en el lugar del equipo: quien lleva una semana no compite. */
export const DIAS_MINIMOS_LUGAR = 20;
/** Con menos jornadas, «100 % puntual» no dice nada. */
export const JORNADAS_MINIMAS = 10;

export type FilaVenta = RawKpi & { date: Date; salesCapturedAt?: Date | null };
export type FilaAsistencia = { date: Date; status: AttendanceStatus; minutesLate: number };

export type Wrapped = {
  anio: number;
  nombre: string;
  /** Primer día con venta capturada, AAAA-MM-DD. */
  desde: string;
  /** Si la captura empezó después del primer mes del año. */
  parcial: boolean;
  venta: { total: number; dias: number; piezas: number; tickets: number };
  /** Solo los meses completos que existen en los DOS años. */
  comparacion: { actual: number; anterior: number; cambio: number; meses: number[] } | null;
  meses: Array<{ mes: number; venta: number }>;
  mejorMes: { mes: number; venta: number } | null;
  mejorDia: { fecha: string; venta: number } | null;
  asistencia: { jornadas: number; puntuales: number; puntualidad: number; racha: number; desde: string } | null;
  lugar: { puesto: number; de: number } | null;
  /** Estimado de los meses ya cerrados. Se calcula en `lib/wrapped-comision.ts`. */
  comision: { total: number; meses: MesDeComision[]; mejor: MesDeComision } | null;
};

export type MesDeComision = { mes: number; monto: number };

const clave = (fecha: Date) => fecha.toISOString().slice(0, 10);
const redondo = (n: number) => Math.round(n * 100) / 100;

/** Sin un solo peso ganado no hay pantalla que enseñar. */
export function resumirComisiones(meses: MesDeComision[]): Wrapped["comision"] {
  const pagados = meses.filter((m) => m.monto > 0).sort((a, b) => a.mes - b.mes);
  if (!pagados.length) return null;
  return {
    total: redondo(pagados.reduce((t, m) => t + m.monto, 0)),
    meses: pagados,
    mejor: pagados.reduce((a, b) => (b.monto > a.monto ? b : a))
  };
}

/** Mes retail de una fecha: el que contiene el centro de sus semanas. */
export function mesRetail(fecha: Date): { anio: number; mes: number; fin: Date } {
  const { start, end } = retailMonthBoundsFor(fecha);
  const centro = new Date(start.getTime() + 14 * DIA_MS);
  return { anio: centro.getUTCFullYear(), mes: centro.getUTCMonth(), fin: end };
}

/** El año que se cuenta. Durante enero todavía es el que acaba de cerrar. */
export function anioDelWrapped(hoy: Date): number {
  const { anio, mes } = mesRetail(hoy);
  return mes === 0 ? anio - 1 : anio;
}

/** Ventana generosa para la consulta; el año exacto lo decide `mesRetail`. */
export function ventanaDeConsulta(anio: number): { desde: Date; hasta: Date } {
  return { desde: new Date(Date.UTC(anio - 1, 11, 20)), hasta: new Date(Date.UTC(anio + 1, 0, 10)) };
}

/** Una fila por día: aggregateKpis ya sabe cuál de dos filas del mismo día manda. */
function sumar(filas: FilaVenta[]) {
  return aggregateKpis(filas)[0] ?? null;
}

function porMes(filas: FilaVenta[], anio: number) {
  const grupos = new Map<number, { filas: FilaVenta[]; fin: Date }>();
  for (const fila of filas) {
    const m = mesRetail(fila.date);
    if (m.anio !== anio) continue;
    const grupo = grupos.get(m.mes) ?? { filas: [], fin: m.fin };
    grupo.filas.push(fila);
    grupos.set(m.mes, grupo);
  }
  return new Map([...grupos].map(([mes, g]) => [mes, {
    venta: sumar(g.filas)?.sales ?? 0,
    dias: new Set(g.filas.map((f) => clave(f.date))).size,
    fin: g.fin
  }]));
}

function asistenciaDe(filas: FilaAsistencia[], anio: number, hoy: Date): Wrapped["asistencia"] {
  const dias = filas
    .filter((f) => f.date <= hoy && mesRetail(f.date).anio === anio)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  let jornadas = 0, puntuales = 0, racha = 0, mejor = 0;
  for (const dia of dias) {
    if (countsAsAbsence(dia.status)) { racha = 0; continue; }
    // Descansos, vacaciones y pagos de día ni suman ni rompen la racha.
    if (dia.status === "REST" || dia.status === "VACATION" || dia.status === "PAID_DAY") continue;
    jornadas += 1;
    if (countsAsLate(dia)) { racha = 0; continue; }
    puntuales += 1;
    racha += 1;
    mejor = Math.max(mejor, racha);
  }
  if (jornadas < JORNADAS_MINIMAS) return null;
  // Hacia abajo: con un retardo, 99.6 % no puede enseñarse como 100 %.
  return { jornadas, puntuales, puntualidad: Math.floor((puntuales * 100) / jornadas), racha: mejor, desde: clave(dias[0].date) };
}

export function construirWrapped(opciones: {
  anio: number;
  hoy: Date;
  userId: string;
  nombre: string;
  /** Las suyas, de este año y del anterior. */
  propias: FilaVenta[];
  /** Las de los asesores de la tienda este año. Vacío si la persona no es asesora. */
  equipo: FilaVenta[];
  asistencia: FilaAsistencia[];
  comision?: Wrapped["comision"];
}): Wrapped | null {
  const { anio, hoy, userId } = opciones;
  // Las metas se siembran por adelantado: una fila con solo meta no es una venta.
  const valida = (f: FilaVenta) => f.date <= hoy && hasIndividualCapture({
    salesCapturedAt: f.salesCapturedAt, dailySales: Number(f.dailySales), transactions: f.transactions, pieces: f.pieces
  });
  const propias = opciones.propias.filter((f) => f.userId === userId && valida(f));
  const delAnio = propias.filter((f) => mesRetail(f.date).anio === anio).sort((a, b) => a.date.getTime() - b.date.getTime());
  const total = sumar(delAnio);
  if (!total || total.sales <= 0) return null;

  const actual = porMes(propias, anio);
  const anterior = porMes(propias, anio - 1);
  const comunes = [...actual.keys()].sort((a, b) => a - b).filter((mes) => {
    const a = actual.get(mes)!, b = anterior.get(mes);
    return b && a.fin < hoy && a.dias >= DIAS_MINIMOS_MES && b.dias >= DIAS_MINIMOS_MES;
  });
  const sumaActual = redondo(comunes.reduce((t, m) => t + actual.get(m)!.venta, 0));
  const sumaAnterior = redondo(comunes.reduce((t, m) => t + anterior.get(m)!.venta, 0));

  const meses = [...actual].map(([mes, m]) => ({ mes, venta: m.venta })).sort((a, b) => a.mes - b.mes);
  const mejorMes = meses.length > 1 ? meses.reduce((a, b) => (b.venta > a.venta ? b : a)) : null;

  const dias = new Map<string, FilaVenta[]>();
  for (const f of delAnio) dias.set(clave(f.date), [...(dias.get(clave(f.date)) ?? []), f]);
  const mejorDia = [...dias].map(([fecha, filas]) => ({ fecha, venta: sumar(filas)?.sales ?? 0 })).reduce((a, b) => (b.venta > a.venta ? b : a));

  // Por venta total acumulada, NO por avance contra la meta como en KPIs: los
  // días con meta y sin captura no entran aquí, y eso movía el lugar.
  const equipo = opciones.equipo.filter((f) => valida(f) && mesRetail(f.date).anio === anio);
  const diasDe = new Map<string, Set<string>>();
  for (const f of equipo) diasDe.set(f.userId, (diasDe.get(f.userId) ?? new Set()).add(clave(f.date)));
  const tabla = aggregateKpis(equipo.filter((f) => diasDe.get(f.userId)!.size >= DIAS_MINIMOS_LUGAR)).sort((a, b) => b.sales - a.sales);
  const puesto = tabla.findIndex((r) => r.userId === userId) + 1;

  return {
    anio,
    nombre: opciones.nombre,
    desde: clave(delAnio[0].date),
    parcial: mesRetail(delAnio[0].date).mes > 0,
    venta: { total: total.sales, dias: dias.size, piezas: total.pieces, tickets: total.transactions },
    comparacion: comunes.length && sumaAnterior > 0
      ? { actual: sumaActual, anterior: sumaAnterior, cambio: Math.round(((sumaActual - sumaAnterior) / sumaAnterior) * 1000) / 10, meses: comunes }
      : null,
    meses,
    mejorMes,
    mejorDia: mejorDia.venta > 0 ? mejorDia : null,
    asistencia: asistenciaDe(opciones.asistencia, anio, hoy),
    lugar: puesto > 0 && tabla.length > 1 ? { puesto, de: tabla.length } : null,
    comision: opciones.comision ?? null
  };
}

/**
 * ⚠️ Cerrado al equipo hasta que Adrián lo apruebe: `WRAPPED_ABIERTO=1` en el
 * `.env`. Mientras tanto solo lo abre administración de plataforma. Se lee al
 * decidir y no al cargar el módulo.
 */
export function wrappedVisible(sesion: { platformAdmin?: boolean }): boolean {
  return process.env.WRAPPED_ABIERTO === "1" || sesion.platformAdmin === true;
}

/**
 * Las comisiones van con su propio interruptor, `WRAPPED_COMISIONES`: `1` para
 * todos, o los números de empleado que ya pueden verlas, separados por coma.
 * Sin ella, nadie.
 */
export function comisionesVisibles(sesion: { employeeNumber: string }): boolean {
  const valor = process.env.WRAPPED_COMISIONES?.trim();
  if (!valor) return false;
  return valor === "1" || valor.split(",").some((n) => n.trim() === sesion.employeeNumber);
}
