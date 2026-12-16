import { countsAsLate, esRegresoPorRetardos, type AttendanceStatus } from "@/lib/attendance";
import { prisma } from "@/lib/prisma";
import { RETARDO_LIMIT } from "@/lib/quincena";
import { retailMonthBoundsFor } from "@/lib/report-deadlines";

export type RetardosPrevios = {
  /** Retardos del mes retail ANTES de ese día. */
  previos: number;
  /** El último retardo todavía no le ha costado un día. */
  sinCobrar: boolean;
};

export const SIN_RETARDOS: RetardosPrevios = { previos: 0, sinCobrar: false };

/**
 * Si ese día se puede registrar como falta por 3 retardos.
 *
 * Dos casos: llega tarde y ese ES el tercero, o ya los tenía y se le regresa
 * otro día. ⚠️ En el segundo, los mismos retardos no cuestan dos días: después
 * de una falta de estas hace falta un retardo nuevo.
 */
export function puedeRegresarse(r: RetardosPrevios, llegoTarde: boolean): boolean {
  return llegoTarde ? r.previos + 1 >= RETARDO_LIMIT : r.previos >= RETARDO_LIMIT && r.sinCobrar;
}

/**
 * Cómo iba cada quien en el mes RETAIL antes de ese día. Solo cuenta días
 * anteriores: al corregir una fecha pasada, un retardo posterior no puede
 * convertirla en «la tercera».
 */
export async function retardosAntesDe(storeId: string, date: Date, userIds?: string[]): Promise<Map<string, RetardosPrevios>> {
  const filas = await prisma.attendance.findMany({
    where: {
      storeId,
      ...(userIds ? { userId: { in: userIds } } : {}),
      date: { gte: retailMonthBoundsFor(date).start, lt: date },
      status: { in: ["LATE", "INVENTORY", "ABSENT"] }
    },
    select: { userId: true, date: true, status: true, minutesLate: true, entryText: true },
    orderBy: { date: "asc" }
  });
  const cuenta = new Map<string, RetardosPrevios>();
  for (const fila of filas) {
    const actual = cuenta.get(fila.userId) ?? SIN_RETARDOS;
    if (esRegresoPorRetardos(fila)) cuenta.set(fila.userId, { ...actual, sinCobrar: false });
    else if (countsAsLate({ status: fila.status as AttendanceStatus, minutesLate: fila.minutesLate })) {
      cuenta.set(fila.userId, { previos: actual.previos + 1, sinCobrar: true });
    }
  }
  return cuenta;
}
