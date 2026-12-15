import { NextResponse } from "next/server";
import { isApiError } from "@/lib/api";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { confirmarDesdeAvisos } from "@/lib/comunicado-lectura";
import { prisma } from "@/lib/prisma";
import { notificationScope } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const persona = notificationScope(session);
  const result = await prisma.$transaction(async (tx) => {
    const avisos = await tx.notification.findMany({
      where: { ...persona, readAt: null, type: "NEW_ANNOUNCEMENT" },
      select: { type: true, body: true, createdAt: true }
    });
    await confirmarDesdeAvisos(tx, persona, avisos);
    return tx.notification.updateMany({ where: { ...persona, readAt: null }, data: { readAt: new Date() } });
  });
  return NextResponse.json({ updated: result.count });
}
