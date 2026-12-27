import type { Prisma } from "@/lib/prisma-client";
import { COUNT_KIND_DAILY, nextSectionPosition } from "@/lib/daily-count";

type Tx = Prisma.TransactionClient;

const candado = (tx: Tx, clave: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${clave}))`;

/**
 * El conteo de la sección en ese día; lo abre si no existe.
 *
 * ⚠️ **Bajo candado.** No hay índice único sobre (tienda, sección, día) para el
 * conteo diario: dos teléfonos a la vez pasarían los dos por el hueco entre la
 * consulta y el alta y quedarían dos conteos del mismo día, cada uno con la
 * mitad de los marbetes.
 */
export async function abrirConteoDiario(tx: Tx, storeId: string, section: string, date: string) {
  await candado(tx, `conteo-diario:${storeId}:${section}:${date}`);
  const donde = { storeId, kind: COUNT_KIND_DAILY, section, date: new Date(`${date}T00:00:00.000Z`) };
  const existing = await tx.cycleCount.findFirst({ where: donde });
  if (existing) return { count: existing, created: false };
  return { count: await tx.cycleCount.create({ data: donde }), created: true };
}

/**
 * Suma el marbete al juego de la sección. La posición de export se asigna aquí,
 * una sola vez.
 *
 * ⚠️ Bajo candado: dos marbetes nuevos a la vez calcularían la misma posición y
 * el índice único rechazaría a uno.
 */
export async function enrolarMarbete(tx: Tx, storeId: string, section: string, tagId: string) {
  await candado(tx, `seccion:${storeId}:${section}`);
  const taken = await tx.cycleCountTag.findMany({ where: { storeId, section }, select: { sectionPosition: true } });
  await tx.cycleCountTag.update({
    where: { id: tagId },
    data: { section, sectionPosition: nextSectionPosition(taken.map((item) => item.sectionPosition ?? 0)) }
  });
}

/** Pone en fila a quienes escriben el mismo marbete del mismo conteo. */
export const candadoDeMarbete = (tx: Tx, countId: string, tagId: string) => candado(tx, `marbete:${countId}:${tagId}`);
