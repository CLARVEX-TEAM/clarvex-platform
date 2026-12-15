import type { Prisma } from "@/lib/prisma-client";

/**
 * Las dos lecturas de un comunicado --la del comunicado y la de su
 * notificación-- son la MISMA para quien lo lee.
 *
 * ⚠️ Iban por separado y nadie lo sabía: en diciembre de 2026 una asesora marcó
 * la notificación como leída y el recordatorio le siguió llegando dos veces al
 * día, porque él mira `AnnouncementRead`.
 *
 * `Notification` no guarda de qué comunicado es. Se reconoce por el título, que
 * va en el cuerpo, y por la hora: las dos filas nacen en la misma transacción.
 */
const MARGEN_MS = 5 * 60_000;

type Persona = { storeId: string; userId: string };
type Aviso = { type: string; body: string; createdAt: Date };

export function comunicadosDeLosAvisos(
  avisos: Aviso[],
  comunicados: { id: string; title: string; createdAt: Date }[]
): string[] {
  return comunicados
    .filter((c) => avisos.some((a) =>
      a.type === "NEW_ANNOUNCEMENT" && a.body === c.title && Math.abs(a.createdAt.getTime() - c.createdAt.getTime()) <= MARGEN_MS))
    .map((c) => c.id);
}

/** Leyó la notificación: cuenta como leído el comunicado. */
export async function confirmarDesdeAvisos(tx: Prisma.TransactionClient, persona: Persona, avisos: Aviso[]): Promise<void> {
  const titulos = avisos.filter((a) => a.type === "NEW_ANNOUNCEMENT").map((a) => a.body);
  if (titulos.length === 0) return;
  const comunicados = await tx.announcement.findMany({
    where: { storeId: persona.storeId, title: { in: titulos } },
    select: { id: true, title: true, createdAt: true }
  });
  const ids = comunicadosDeLosAvisos(avisos, comunicados);
  if (ids.length === 0) return;
  await tx.announcementRead.createMany({
    data: ids.map((announcementId) => ({ announcementId, userId: persona.userId })),
    skipDuplicates: true
  });
}

/** Y al revés: confirmó el comunicado, su notificación deja de estar pendiente. */
export async function apagarAvisoDelComunicado(
  tx: Prisma.TransactionClient,
  persona: Persona,
  comunicado: { title: string; createdAt: Date }
): Promise<void> {
  await tx.notification.updateMany({
    where: {
      ...persona, type: "NEW_ANNOUNCEMENT", body: comunicado.title, readAt: null,
      createdAt: { gte: new Date(comunicado.createdAt.getTime() - MARGEN_MS), lte: new Date(comunicado.createdAt.getTime() + MARGEN_MS) }
    },
    data: { readAt: new Date() }
  });
}

/** Un solo mensaje con todo lo que le falta, no uno por comunicado. */
export function recordatorioDeComunicados(nombre: string, titulos: string[]): string {
  const primero = nombre.trim().split(/\s+/)[0] ?? "";
  const como = "Ábrelos en la app y toca *Marcar como leído*.";
  if (titulos.length === 1) return `📢 ${primero}, te falta confirmar el comunicado «${titulos[0]}». ${como.replace("Ábrelos", "Ábrelo")}`;
  return `📢 ${primero}, te faltan por confirmar ${titulos.length} comunicados:\n${titulos.map((t) => `• ${t}`).join("\n")}\n\n${como}`;
}
