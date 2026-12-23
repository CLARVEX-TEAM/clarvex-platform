import { semanaRetail } from "@/lib/calendario-retail";
import { retailWeekRange } from "@/lib/cron-time";
import { prisma } from "@/lib/prisma";

/**
 * Numero de semana retail y nombre de tienda, para bautizar el archivo del
 * visual: `RF_W34_SAN_AGUSTIN.pptx`.
 *
 * El numero se lee de `Kpi.weekNumber`. Si esa semana todavia no tiene KPIs, sale
 * de `lib/calendario-retail`, que es la misma cuenta de la empresa. ⚠️ No escribir
 * aqui otra: contar domingos desde la ultima semana daba 53 en enero de 2027.
 */
export async function semanaYTienda(storeId: string, hoy: Date): Promise<{
  semana: number;
  tienda: string;
  exacta: boolean;
}> {
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { name: true } });
  if (!store) throw new Error("Tienda no encontrada.");

  // "TH SAN AGUSTIN" -> "SAN_AGUSTIN". La marca sobra: el archivo ya vive en la
  // carpeta de su tienda y el nombre queda mas corto.
  const tienda = store.name
    .replace(/^(TH|GUESS)\s+/i, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "_");

  const { weekStart, weekEnd } = retailWeekRange(hoy);

  const enLaSemana = await prisma.kpi.findFirst({
    where: { storeId, date: { gte: weekStart, lte: weekEnd }, weekNumber: { not: null } },
    select: { weekNumber: true }
  });
  if (enLaSemana?.weekNumber) return { semana: enLaSemana.weekNumber, tienda, exacta: true };

  return { semana: semanaRetail(weekStart).numero, tienda, exacta: false };
}
