import { after, NextResponse } from "next/server";
import { requireAdminCapture } from "@/lib/admin-capture-auth";
import { prisma } from "@/lib/prisma";
import { DEFAULT_UNIFORMS } from "@/lib/uniforms";
import { uniformCapture } from "@/lib/uniform-day-input";

import { guardarConAviso, enviarUniformesPendientes } from "@/lib/uniformes-aviso";

export const dynamic = "force-dynamic";
const options = { headers: { "Cache-Control": "private, no-store" } };
class DiaModificado extends Error {}

export async function GET(request: Request) {
  const unauthorized = requireAdminCapture(request);
  if (unauthorized) return unauthorized;
  const storeId = new URL(request.url).searchParams.get("storeId")?.trim();
  if (!storeId || storeId.length > 64) return NextResponse.json({ error: "Tienda inválida." }, { status: 400 });
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { id: true } });
  if (!store) return NextResponse.json({ error: "Tienda no encontrada." }, { status: 404 });
  const rows = await prisma.uniformDay.findMany({ where: { storeId }, select: {
    weekday: true, womanTop: true, womanBottom: true, manTop: true, manBottom: true, note: true, updatedAt: true
  } });
  const days = DEFAULT_UNIFORMS.map(defaultDay => {
    const row = rows.find(d => d.weekday === defaultDay.weekday);
    if (!row) return { ...defaultDay, version: null };
    const { updatedAt, ...day } = row;
    return { ...day, version: updatedAt.toISOString() };
  });
  return NextResponse.json({ ok: true, days }, options);
}

export async function POST(request: Request) {
  const unauthorized = requireAdminCapture(request);
  if (unauthorized) return unauthorized;
  const parsed = uniformCapture.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Revisa las prendas y los días seleccionados." }, { status: 422 });
  const { storeId, actor, days } = parsed.data;
  try {
    const { valor: saved, avisar } = await prisma.$transaction(tx => guardarConAviso(tx, storeId, async () => {
      const versions = [];
      for (const { weekday, version, ...fields } of days.sort((a,b) => a.weekday - b.weekday)) {
        const data = { ...fields, note: fields.note || null };
        const key = { storeId, weekday };
        if (version === null) {
          await tx.uniformDay.create({ data: { ...key, ...data } });
        } else {
          const result = await tx.uniformDay.updateMany({ where: { ...key, updatedAt: new Date(version) }, data });
          if (!result.count) throw new DiaModificado();
        }
        const row = await tx.uniformDay.findUniqueOrThrow({ where: { storeId_weekday: key }, select: { updatedAt: true } });
        versions.push({ weekday, version: row.updatedAt.toISOString() });
      }
      await tx.auditLog.create({ data: { storeId, actorName: actor, action: "uniforms.update", entity: "UniformDay",
        detail: "Retool · días modificados: " + days.map(d => d.weekday).join(", ") } });
      return versions;
    }));
    if (avisar) after(() => enviarUniformesPendientes(storeId));
    return NextResponse.json({ ok: true, saved }, options);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    if (error instanceof DiaModificado || code === "P2002" || code === "P2034")
      return NextResponse.json({ error: "Otra persona cambió el uniforme. Recarga la semana antes de guardar." }, { status: 409 });
    if (code === "P2003") return NextResponse.json({ error: "Tienda no encontrada." }, { status: 404 });
    throw error;
  }
}
