import { prisma } from "@/lib/prisma";
import { ACCION_FEEDBACK, ALERTA_GRACIAS, ALERTA_PEDIDO, VENTANA_FEEDBACK_MS, opinionExplicita, pedidoVigente, type TipoDeMensaje } from "@/lib/feedback-equipo";

async function pedidoAbierto(storeId: string, userId: string, ahora: Date): Promise<{ id: string } | null> {
  const pedido = await prisma.retailAlertLog.findFirst({
    where: { storeId, userId, alertType: ALERTA_PEDIDO, createdAt: { gte: new Date(ahora.getTime() - VENTANA_FEEDBACK_MS) } },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true }
  });
  return pedido && pedidoVigente(pedido.createdAt, ahora) ? pedido : null;
}

/** Sin pedido abierto no hay nada que clasificar: todo va al bot. */
export async function tieneEncuestaAbierta(storeId: string, userId: string): Promise<boolean> {
  return Boolean(await pedidoAbierto(storeId, userId, new Date()));
}

/**
 * Si esta persona tiene un pedido de feedback abierto, guarda su mensaje como
 * feedback y dice si toca agradecer (solo la primera vez por pedido). Cuando el
 * bot también va a contestar no se agradece: su respuesta ya es una respuesta.
 *
 * Devuelve `null` si no hay pedido abierto.
 */
export async function registrarFeedback(opciones: {
  storeId: string;
  userId: string;
  nombre: string | null;
  texto: string;
  esAudio: boolean;
  tipo?: TipoDeMensaje;
  ahora?: Date;
}): Promise<{ agradecer: boolean } | null> {
  const opinion = opinionExplicita(opciones.texto) ?? opciones.texto.trim();
  const tipo = opciones.tipo ?? "opinion";
  const ahora = opciones.ahora ?? new Date();
  const pedido = await pedidoAbierto(opciones.storeId, opciones.userId, ahora);
  if (!pedido) return null;

  await prisma.auditLog.create({
    data: {
      storeId: opciones.storeId,
      actorId: opciones.userId,
      actorName: opciones.nombre ?? opciones.userId,
      action: ACCION_FEEDBACK,
      entity: "FeedbackEquipo",
      entityId: pedido.id,
      detail: `${tipo === "duda" ? "(por confirmar) " : ""}${opciones.esAudio ? "(nota de voz) " : ""}${opinion}`
    }
  });

  if (tipo !== "opinion") return { agradecer: false };

  // ⚠️ El índice único es quien decide si ya se agradeció: dos mensajes
  // seguidos llegan casi a la vez y una consulta previa dejaría pasar los dos.
  const gracias = await prisma.retailAlertLog.createMany({
    data: [{ storeId: opciones.storeId, userId: opciones.userId, periodKey: pedido.id, alertType: ALERTA_GRACIAS }],
    skipDuplicates: true
  });
  return { agradecer: gracias.count > 0 };
}
