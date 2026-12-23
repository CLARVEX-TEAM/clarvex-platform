import {
  normalizeDiscountEntry,
  type DiscountCaptureEntry,
  type NormalizedDiscountEntry
} from "@/lib/discount-capture-entry";
import { semanaDeCaptura } from "@/lib/calendario-retail";
import { resolveMonterreyDate } from "@/lib/cron-time";
import { buildUserByEmployeeNumber } from "@/lib/employee-match";
import { prisma } from "@/lib/prisma";

/**
 * Captura manual del margen DTO (descuentos del punto de venta).
 *
 * ⚠️ Esta fuente NO crea filas propias. El margen es un dato SEMANAL y `Kpi` es
 * diaria, así que se guarda en la **primera fila de la semana** y en el resto
 * queda `null`. Es el patrón de fila ancla: si el mismo importe se repitiera en
 * los siete días, cualquier suma semanal lo multiplicaría por siete.
 *
 * Consecuencia directa: **hace falta que ya existan KPIs de esa semana.** Si no
 * los hay, no hay dónde anclar y se avisa en vez de crear filas a medias — una
 * fila de KPI inventada solo para colgar un descuento falsearía venta y metas.
 *
 * Espejo de `importDiscounts` en `lib/data-source-sync.ts:743-788`.
 */

export type DiscountCaptureResult = {
  weeksUpdated: number;
  employeesNotFound: string[];
  weeksWithoutKpis: string[];
  errors: string[];
};

export async function captureDiscounts(
  storeId: string,
  entries: DiscountCaptureEntry[]
): Promise<{ ok: false; errors: string[] } | { ok: true; result: DiscountCaptureResult }> {
  const normalized: NormalizedDiscountEntry[] = [];
  const errors: string[] = [];
  const hoy = new Date(`${resolveMonterreyDate().dateKey}T00:00:00.000Z`);
  const semanas = new Map<NormalizedDiscountEntry, { inicio: Date; fin: Date }>();
  for (const entry of entries) {
    const outcome = normalizeDiscountEntry(entry);
    if (!outcome.ok) { errors.push(outcome.error); continue; }
    const semana = semanaDeCaptura(outcome.value, hoy);
    if (!semana) {
      errors.push(`${outcome.value.employeeNumber}: no se reconoce la semana ${outcome.value.weekNumber}. Recarga la pantalla y vuelve a intentarlo.`);
      continue;
    }
    normalized.push(outcome.value);
    semanas.set(outcome.value, semana);
  }
  if (errors.length > 0) return { ok: false, errors };

  // Una misma persona y semana enviadas dos veces: gana la última.
  const deduped = Array.from(
    new Map(normalized.map((item) => [`${item.employeeNumber}:${semanas.get(item)!.inicio.toISOString()}`, item])).values()
  );

  const employeeNumbers = Array.from(new Set(deduped.map((item) => item.employeeNumber)));
  const users = employeeNumbers.length > 0
    ? await prisma.user.findMany({
        where: {
          storeId,
          OR: [
            { employeeNumber: { in: employeeNumbers } },
            { employeeNumberAliases: { some: { employeeNumber: { in: employeeNumbers } } } }
          ]
        },
        select: { id: true, employeeNumber: true, employeeNumberAliases: { select: { employeeNumber: true } } }
      })
    : [];
  const userByEmployee = buildUserByEmployeeNumber(users);
  const employeesNotFound = employeeNumbers.filter((number) => !userByEmployee.has(number));

  let weeksUpdated = 0;
  const weeksWithoutKpis: string[] = [];
  const writeErrors: string[] = [];

  for (const item of deduped) {
    const userId = userByEmployee.get(item.employeeNumber);
    if (!userId) continue;

    // ⚠️ Por FECHAS, nunca por `weekNumber`: el número se repite cada año y en
    // enero de 2027 la «semana 1» escribía sobre la de 2026. Tampoco por
    // `weekStart`, que en esta tabla puede valer lo mismo que `date`.
    const semana = semanas.get(item)!;
    const weekKpis = await prisma.kpi.findMany({
      where: { storeId, userId, date: { gte: semana.inicio, lte: semana.fin } },
      orderBy: { date: "asc" },
      select: { id: true, discountDaily: true, grossSales: true }
    });

    if (weekKpis.length === 0) {
      weeksWithoutKpis.push(`${item.employeeNumber} (semana ${item.weekNumber})`);
      continue;
    }

    // ⚠️ Simétrico al candado de `lib/kpi-capture`: esta semana ya trae el
    // margen día a día (del reporte del POS). Escribirle encima el total
    // semanal en la fila ancla haría que la lectura sumara las dos cosas y el
    // descuento saliera inflado — y el margen es un TECHO, así que pasarse se
    // lee como que la tienda descontó de más.
    if (weekKpis.some((row) => row.discountDaily && row.grossSales !== null)) {
      writeErrors.push(
        `${item.employeeNumber} (semana ${item.weekNumber}): esa semana ya tiene el margen capturado DÍA A DÍA desde el reporte del POS. No se captura también por semana.`
      );
      continue;
    }

    try {
      // El ancla —el primer día de la semana— recibe los totales.
      await prisma.kpi.update({
        where: { id: weekKpis[0].id },
        data: {
          grossSales: item.grossSales,
          discountAmount: item.discountAmount,
          discountMargin: item.discountMargin
        }
      });

      // Y el resto de la semana se limpia, para que ninguna suma cuente doble.
      const restIds = weekKpis.slice(1).map((row) => row.id);
      if (restIds.length > 0) {
        await prisma.kpi.updateMany({
          where: { id: { in: restIds } },
          data: { grossSales: null, discountAmount: null, discountMargin: null }
        });
      }
      weeksUpdated += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Error desconocido";
      writeErrors.push(`Empleado ${item.employeeNumber}, semana ${item.weekNumber}: ${message}`);
    }
  }

  return {
    ok: true,
    result: { weeksUpdated, employeesNotFound, weeksWithoutKpis, errors: writeErrors }
  };
}
