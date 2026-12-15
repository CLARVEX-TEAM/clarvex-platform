import { NextResponse } from "next/server";
import { z } from "zod";
import { denyDemo, isApiError, parseJson, requireSession } from "@/lib/api";
import { ACCION_FEEDBACK, LARGO_OPINION, ORIGEN_APP, PERIODO_APP, opinionAbierta } from "@/lib/feedback-equipo";
import { claveDeLaPeticion, conIdempotencia } from "@/lib/idempotencia-db";
import { prisma } from "@/lib/prisma";
import { rateLimitUser } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** ¿Está abierto el buzón, y esta persona ya opinó? */
export async function GET() {
  const session = await requireSession();
  if (isApiError(session)) return session;
  if (session.demo || !opinionAbierta()) return NextResponse.json({ abierta: false });
  const enviadas = await prisma.auditLog.count({
    where: {
      action: ACCION_FEEDBACK, entityId: ORIGEN_APP, storeId: session.storeId, actorId: session.userId,
      createdAt: { gte: new Date(PERIODO_APP.desde) }
    }
  });
  return NextResponse.json({ abierta: true, enviada: enviadas > 0 }, { headers: { "Cache-Control": "private, no-store" } });
}

/** Guarda la opinión donde ya se guardan las de WhatsApp. */
export async function POST(request: Request) {
  const session = await requireSession();
  if (isApiError(session)) return session;
  const demo = denyDemo(session);
  if (demo) return demo;
  if (!opinionAbierta()) return NextResponse.json({ error: "El buzón de opiniones ya cerró." }, { status: 410 });
  const parsed = await parseJson(request, z.object({ texto: z.string().trim().min(3).max(LARGO_OPINION) }));
  if ("response" in parsed) return parsed.response;
  const limite = await rateLimitUser("feedback", session.userId, 10);
  if (!limite.allowed) return NextResponse.json({ error: "Espera un momento antes de mandar otro comentario." }, { status: 429 });

  const { texto } = parsed.data;
  const salida = await conIdempotencia({
    clave: claveDeLaPeticion(request), storeId: session.storeId, userId: session.userId,
    route: "/api/feedback", cuerpo: { userId: session.userId, texto }
  }, async () => {
    await prisma.auditLog.create({
      data: {
        storeId: session.storeId, actorId: session.userId, actorName: session.name,
        action: ACCION_FEEDBACK, entity: "FeedbackEquipo", entityId: ORIGEN_APP, detail: texto
      }
    });
    return { status: 201, body: { ok: true } };
  });
  return NextResponse.json(salida.body, { status: salida.status });
}
