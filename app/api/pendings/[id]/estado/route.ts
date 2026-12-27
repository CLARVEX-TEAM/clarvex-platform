import { NextResponse } from "next/server";
import { z } from "zod";
import { isApiError } from "@/lib/api";
import { leerEntrega } from "@/lib/entrega-diferida";
import { serializePending } from "@/lib/pending";
import { retirarAvisosDelPendiente } from "@/lib/pendiente-cierre";
import { prisma } from "@/lib/prisma";
import { requireSessionOrRetool } from "@/lib/retool-auth";

export const dynamic = "force-dynamic";

const ESTADO = z.enum(["PENDIENTE", "EN_PROCESO", "COMPLETADO"]);
const consulta = z.object({ antes: ESTADO, ahora: ESTADO });

/**
 * POST — gerencia mueve un pendiente, con señal o desde la cola.
 *
 * Todo va en la dirección (`?antes=…&ahora=…`) para que la pantalla sepa qué
 * espera sin abrir el contenido de la cola, que en Android no se puede listar.
 *
 * ⚠️ `antes` es lo que la persona VEÍA. Si alguien lo movió mientras no había
 * señal, no se pisa: reabriría algo que ya se había cerrado.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSessionOrRetool(request, ["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) return session;
  const entrega = await leerEntrega(request, session, z.unknown());
  if ("response" in entrega) return entrega.response;
  const leido = consulta.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!leido.success) return NextResponse.json({ error: "Estado no válido." }, { status: 400 });
  const { antes, ahora } = leido.data;

  const movido = await prisma.$transaction(async (tx) => {
    // El `status` en el filtro deja pasar a uno solo si llegan dos a la vez.
    const { count } = await tx.pending.updateMany({
      where: { id, storeId: session.storeId, status: antes },
      data: { status: ahora, cierreSolicitadoAt: null }
    });
    const pending = await tx.pending.findFirst({ where: { id, storeId: session.storeId }, include: { cursos: true } });
    if (count > 0 && pending && ahora === "COMPLETADO") await retirarAvisosDelPendiente(tx, session.storeId, pending);
    return pending;
  });
  if (!movido) return NextResponse.json({ error: "Ese pendiente ya no existe." }, { status: 404 });
  // Repetirlo también cae aquí: ya está como se pidió.
  if (movido.status !== ahora) {
    return NextResponse.json({ error: "Alguien lo cambió antes. Revísalo y vuelve a intentarlo." }, { status: 409 });
  }
  return NextResponse.json({ pending: serializePending(movido) });
}
