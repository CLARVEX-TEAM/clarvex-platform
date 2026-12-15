import { prisma } from "@/lib/prisma";
import { ACCION_FEEDBACK, ALERTA_GRACIAS, ALERTA_PEDIDO, VENTANA_FEEDBACK_MS, opinionExplicita, pedidoVigente } from "@/lib/feedback-equipo";

/**
 * Si esta persona tiene un pedido de feedback abierto, guarda su mensaje como
 * feedback y dice si toca agradecer (solo la primera vez por pedido).
 *
 * Devuelve `null` si no hay pedido abierto: el mensaje sigue al bot de siempre.
 */
export async function registrarFeedback(opciones: {
  storeId: string;
  userId: string;
  nombre: string | null;
  texto: string;
  esAudio: boolean;
  ahora?: Date;
}): Promise<{ agradecer: boolean } | null> {
  const opinion = opinionExplicita(opciones.texto);
  if (!opinion) return null;
  const ahora = opciones.ahora ?? new Date();
  const pedido = await prisma.retailAlertLog.findFirst({
    where: {
      storeId: opciones.storeId,
      userId: opciones.userId,
      alertType: ALERTA_PEDIDO,
      createdAt: { gte: new Date(ahora.getTime() - VENTANA_FEEDBACK_MS) }
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true }
  });
  if (!pedido || !pedidoVigente(pedido.createdAt, ahora)) return null;

  await prisma.auditLog.create({
    data: {
      storeId: opciones.storeId,
      actorId: opciones.userId,
      actorName: opciones.nombre ?? opciones.userId,
      action: ACCION_FEEDBACK,
      entity: "FeedbackEquipo",
      entityId: pedido.id,
      detail: opciones.esAudio ? `(nota de voz) ${opinion}` : opinion
    }
  });

  // ⚠️ El índice único es quien decide si ya se agradeció: dos mensajes
  // seguidos llegan casi a la vez y una consulta previa dejaría pasar los dos.
  const gracias = await prisma.retailAlertLog.createMany({
    data: [{ storeId: opciones.storeId, userId: opciones.userId, periodKey: pedido.id, alertType: ALERTA_GRACIAS }],
    skipDuplicates: true
  });
  return { agradecer: gracias.count > 0 };
}
