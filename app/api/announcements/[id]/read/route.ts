import { NextResponse } from "next/server";
import { z } from "zod";
import { isApiError } from "@/lib/api";
import { leerEntrega } from "@/lib/entrega-diferida";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { apagarAvisoDelComunicado } from "@/lib/comunicado-lectura";
import { prisma } from "@/lib/prisma";
import { dispatchPushToUsers } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const parsed = await leerEntrega(request, session, z.object({ read: z.boolean() }));
  if ("response" in parsed) return parsed.response;
  const announcement = await prisma.announcement.findFirst({ where: { id, storeId: session.storeId } });
  if (!announcement) return NextResponse.json({ error: "Comunicado no encontrado." }, { status: 404 });
  if (parsed.data.read) {
    const nueva = await prisma.$transaction(async (tx) => {
      // Repetirlo no mueve la hora en que lo leyó ni vuelve a avisar a gerencia.
      const { count } = await tx.announcementRead.createMany({ data: [{ announcementId: id, userId: session.userId }], skipDuplicates: true });
      await apagarAvisoDelComunicado(tx, { storeId: session.storeId, userId: session.userId }, announcement);
      return count > 0;
    });
    if (nueva && session.role === "ASESOR") {
      const managers = await prisma.user.findMany({ where: { storeId: session.storeId, role: { in: ["GERENTE", "SUBGERENTE"] } }, select: { id: true } });
      const managerIds = managers.map((m) => m.id);
      if (managerIds.length > 0) {
        dispatchPushToUsers(managerIds, { title: "👁 Comunicado leído", body: `${session.name} leyó "${announcement.title}"`, tag: "comunicado-leido", url: "/comunicados" }).catch(() => undefined);
      }
    }
  } else {
    await prisma.announcementRead.deleteMany({ where: { announcementId: id, userId: session.userId } });
  }
  return NextResponse.json({ ok: true });
}
