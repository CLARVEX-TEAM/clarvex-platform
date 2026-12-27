import { NextResponse } from "next/server";
import { isApiError } from "@/lib/api";
import { leerEntrega, unaSolaVez } from "@/lib/entrega-diferida";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { signR2Url } from "@/lib/r2";
import { pendingInput, serializePending } from "@/lib/pending";
import { prisma } from "@/lib/prisma";
import { createNotifications } from "@/lib/notifications";
import { dispatchPushToUsers } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireSessionOrRetool(request, ["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) return session;
  const [pendings, users] = await Promise.all([
    prisma.pending.findMany({
      where: { storeId: session.storeId },
      include: { cursos: true },
      orderBy: [{ priority: "desc" }, { dueDate: "asc" }]
    }),
    prisma.user.findMany({
      where: { storeId: session.storeId, active: true, checklistOnly: false },
      select: { id: true, name: true, role: true, photoUrl: true },
      orderBy: [{ role: "asc" }, { name: "asc" }]
    })
  ]);
  return NextResponse.json({
    pendings: pendings.map(serializePending),
    users: await Promise.all(users.map(async (user) => ({ ...user, photoUrl: await signR2Url(user.photoUrl) })))
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request, ["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) return session;
  const parsed = await leerEntrega(request, session, pendingInput);
  if ("response" in parsed) return parsed.response;
  const owner = await prisma.user.findFirst({ where: { id: parsed.data.ownerId, storeId: session.storeId } });
  if (!owner) return NextResponse.json({ error: "El responsable no pertenece a tu tienda." }, { status: 400 });
  const { cursos, tipo, ...datos } = parsed.data;
  const esCurso = tipo === "CURSO";
  if (esCurso && !cursos?.length) return NextResponse.json({ error: "Un curso necesita al menos un curso en su matriz." }, { status: 400 });
  return unaSolaVez(request, session, "/api/pendings", parsed.data, async () => {
  const item = await prisma.$transaction(async (tx) => {
      const created = await tx.pending.create({
        data: {
          ...datos,
          tipo: esCurso ? "CURSO" : "PENDIENTE",
          dueDate: new Date(`${datos.dueDate}T12:00:00.000Z`),
          storeId: session.storeId,
          ...(esCurso ? { cursos: { create: cursos!.map((nombre, i) => ({ orden: i + 1, nombre })) } } : {})
        },
        include: { cursos: true }
      });
      await createNotifications(tx, [{
        storeId: session.storeId,
        userId: owner.id,
        type: "PENDING_ASSIGNED",
        title: "Nuevo pendiente asignado",
        body: created.title
      }]);
      return created;
    });
    dispatchPushToUsers([owner.id], { title: "Nuevo pendiente asignado", body: item.title, tag: "pendiente-nuevo", url: "/pendientes" }).catch(() => undefined);
    return NextResponse.json({ pending: serializePending(item) }, { status: 201 });
  });
}
