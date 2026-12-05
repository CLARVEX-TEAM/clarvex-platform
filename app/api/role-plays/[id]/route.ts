import { NextResponse } from "next/server";
import { denyDemo, isApiError } from "@/lib/api";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { esGerencia } from "@/lib/role-play";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** DELETE — gerencia borra un role play de su tienda; queda en la auditoría. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const demo = denyDemo(session);
  if (demo) return demo;
  if (!esGerencia(session)) {
    return NextResponse.json({ error: "Solo gerencia puede borrar role plays." }, { status: 403 });
  }
  const { id } = await params;

  const rp = await prisma.rolePlay.findFirst({
    where: { id, storeId: session.storeId },
    select: { id: true, score: true, date: true, evaluated: { select: { name: true } } }
  });
  if (!rp) return NextResponse.json({ error: "Role play no encontrado." }, { status: 404 });

  await prisma.rolePlay.delete({ where: { id: rp.id } });
  await recordAudit({
    session,
    action: "role-play.delete",
    entity: "RolePlay",
    entityId: rp.id,
    storeId: session.storeId,
    detail: `${rp.evaluated.name} · ${rp.date.toISOString().slice(0, 10)} · ${rp.score}%`
  });
  return NextResponse.json({ ok: true });
}
