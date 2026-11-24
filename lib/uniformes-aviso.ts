import type { Prisma } from "./prisma-client";
import { prisma } from "./prisma";
import { enHorarioDeAvisos } from "./horario-avisos";
import { mergeWithDefaults, type UniformDay } from "./uniforms";
import { diasConCambios, mensajeUniformes } from "./uniformes-mensaje";
import { tarjetaUniformes } from "./uniformes-tarjeta";
import { grupoDeComunicados } from "./whatsapp";
import { whatsappReemplazaPush } from "./whatsapp-canal";
import { enviarMediaPorWhatsApp } from "./whatsapp-media";

const TIPO = "WA_UNIFORMES_GRUPO";
type Tx = Prisma.TransactionClient;
type Cambio = { antes: UniformDay[]; despues: UniformDay[] };

async function semana(tx: Tx, storeId: string) {
  return mergeWithDefaults(await tx.uniformDay.findMany({ where: { storeId }, select: {
    weekday: true, womanTop: true, womanBottom: true, manTop: true, manBottom: true, note: true
  } }));
}

// La misma transacción guarda la edición y su aviso. El bloqueo serializa las
// ediciones de Retool y de la app, incluso cuando todavía no existen los días.
export async function guardarConAviso<T>(tx: Tx, storeId: string, guardar: () => Promise<T>) {
  if (!whatsappReemplazaPush() || !grupoDeComunicados(storeId)) return { valor: await guardar(), avisar: false };
  await tx.$queryRaw`SELECT id FROM "Store" WHERE id = ${storeId} FOR UPDATE`;
  const antes = await semana(tx, storeId);
  const valor = await guardar();
  const despues = await semana(tx, storeId);
  if (!diasConCambios(antes, despues).length) return { valor, avisar: false };

  const filtro = { employeeId: storeId, type: TIPO };
  const ultimo = await tx.dailyNotificationLog.findFirst({ where: filtro, orderBy: { date: "desc" }, select: { date: true } });
  const date = new Date(Math.max(Date.now(), ultimo ? Date.parse(ultimo.date) + 1 : 0)).toISOString();
  await tx.dailyNotificationLog.create({ data: { ...filtro, date, sent: false, case: JSON.stringify({ antes, despues }) } });
  return { valor, avisar: true };
}

export async function enviarUniformesPendientes(storeId: string) {
  const grupo = grupoDeComunicados(storeId);
  if (!grupo || !whatsappReemplazaPush() || !enHorarioDeAvisos()) return;
  try {
    await prisma.$transaction(async tx => {
      // Sólo bloquea a otros remitentes. Se pueden guardar nuevos cambios durante el envío.
      const [lock] = await tx.$queryRaw<{ tomado: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtextextended(${TIPO + storeId}, 0)) AS tomado`;
      if (!lock.tomado) return;
      const pendientes = await tx.dailyNotificationLog.findMany({
        where: { employeeId: storeId, type: TIPO, sent: false }, orderBy: { date: "asc" }, select: { id: true, case: true }
      });
      if (!pendientes.length) return;
      const primero: Cambio = JSON.parse(pendientes[0].case!);
      const ultimo: Cambio = JSON.parse(pendientes[pendientes.length - 1].case!);
      const dias = diasConCambios(primero.antes, ultimo.despues);
      if (dias.length) {
        const tienda = await tx.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true } });
        const png = await tarjetaUniformes(tienda.name, ultimo.despues, dias);
        const enviado = await enviarMediaPorWhatsApp({ phone: grupo, mediaUrl: png.toString("base64"),
          mimetype: "image/png", fileName: "uniformes-de-la-semana.png", caption: mensajeUniformes(dias) });
        if (!enviado) return;
      }
      await tx.dailyNotificationLog.updateMany({ where: { id: { in: pendientes.map(p => p.id) } }, data: { sent: true, case: null } });
    }, { timeout: 45_000 });
  } catch {
    console.warn("[uniformes] Envío pendiente de reintento.");
  }
}
