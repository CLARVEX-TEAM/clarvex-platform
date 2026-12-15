import { NextResponse } from "next/server";
import { isApiError } from "@/lib/api";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { notificationScope, serializeNotification } from "@/lib/notifications";
import { confirmarDesdeAvisos } from "@/lib/comunicado-lectura";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSessionOrRetool(_request);
  if (isApiError(session)) return session;

  const notification = await prisma.notification.findFirst({ where: { id, ...notificationScope(session) } });
  if (!notification) return NextResponse.json({ error: "Notificacion no encontrada." }, { status: 404 });
  const updated = await prisma.$transaction(async (tx) => {
    await confirmarDesdeAvisos(tx, notificationScope(session), [notification]);
    return notification.readAt ? notification : tx.notification.update({ where: { id: notification.id }, data: { readAt: new Date() } });
  });
  return NextResponse.json({ notification: serializeNotification(updated) });
}
