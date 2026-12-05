import { NextResponse } from "next/server";
import { z } from "zod";
import { denyDemo, isApiError, parseJson } from "@/lib/api";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { recordAudit } from "@/lib/audit";
import { claveDeLaPeticion, conIdempotencia } from "@/lib/idempotencia-db";
import { prisma } from "@/lib/prisma";
import { CORTES_ROLE_PLAY, MODALIDADES, ROLE_PLAY, esGerencia, marcadosValidos, puntajeRolePlay } from "@/lib/role-play";
import { PERSON_WHERE } from "@/lib/store-people";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Role plays de venta de la tienda. Ver `lib/role-play.ts`.
 *
 * Gerencia los registra y ve todos los de su tienda; cualquier otra persona ve
 * solo los suyos. Las firmas NO salen en la lista --pesan y no hacen falta para
 * ver el historial--: viajan solo dentro del PDF.
 */

/*
 * ⚠️ Una firma es un PNG en data URL. El tope existe porque viaja en el cuerpo
 * de la petición y se guarda en la fila: un lienzo de 600×200 firmado pesa unos
 * 10-30 KB; 400 KB ya no es una firma.
 */
const firma = z.string().max(400_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, "La firma tiene que ser una imagen PNG.");
const texto = z.string().trim().max(600).optional().transform((v) => (v ? v : null));

const altaSchema = z.object({
  evaluatedId: z.string().min(1).max(64),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida."),
  modality: z.enum(MODALIDADES),
  checks: z.array(z.string().max(64)).max(60),
  didWell: texto,
  missed: texto,
  improve: texto,
  evaluatorSignature: firma.optional(),
  evaluatedSignature: firma.optional()
});

/** GET — la lista, la plantilla del formato y, para gerencia, a quién se puede evaluar. */
export async function GET(request: Request) {
  // ⚠️ Con o sin Retool: Clarvex One llama con su secreto y el correo de quien opera.
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const gerencia = esGerencia(session);

  const [rolePlays, personas] = await Promise.all([
    prisma.rolePlay.findMany({
      where: { storeId: session.storeId, ...(gerencia ? {} : { evaluatedId: session.userId }) },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 200,
      select: {
        id: true, date: true, modality: true, checks: true, score: true, didWell: true, missed: true, improve: true, createdAt: true,
        evaluator: { select: { id: true, name: true } },
        evaluated: { select: { id: true, name: true, role: true } }
      }
    }),
    gerencia
      ? prisma.user.findMany({
          where: { storeId: session.storeId, ...PERSON_WHERE },
          select: { id: true, name: true, role: true },
          orderBy: { name: "asc" }
        })
      : Promise.resolve([])
  ]);

  return NextResponse.json({
    canEvaluate: gerencia,
    plantilla: ROLE_PLAY,
    cortes: CORTES_ROLE_PLAY,
    personas: personas.filter((persona) => persona.id !== session.userId),
    rolePlays: rolePlays.map((rp) => ({
      ...rp,
      date: rp.date.toISOString().slice(0, 10),
      checks: marcadosValidos(Array.isArray(rp.checks) ? (rp.checks as string[]) : [])
    }))
  }, { headers: { "Cache-Control": "private, no-store" } });
}

/** POST — gerencia registra un role play. El puntaje se calcula aquí, no se cree. */
export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const demo = denyDemo(session);
  if (demo) return demo;
  if (!esGerencia(session)) {
    return NextResponse.json({ error: "Solo gerencia puede registrar role plays." }, { status: 403 });
  }

  const parsed = await parseJson(request, altaSchema);
  if ("response" in parsed) return parsed.response;
  const datos = parsed.data;

  /*
   * ⚠️ Quien evalúa tiene que ser una persona de Clarvex. Desde Retool, una cuenta
   * cuyo correo no está dado de alta en la tienda llega con un usuario inventado
   * (`retool:<correo>`), y guardar con él reventaría contra la llave foránea con
   * un error que no dice nada. Se dice aquí qué pasa y cómo se arregla.
   */
  const evaluador = await prisma.user.findFirst({ where: { id: session.userId, storeId: session.storeId }, select: { id: true } });
  if (!evaluador) {
    return NextResponse.json({
      error: "Tu cuenta de Clarvex One no está ligada a una persona de la tienda, y el role play necesita saber quién evaluó. Usa el mismo correo que tienes en Clarvex Team."
    }, { status: 409 });
  }

  if (datos.evaluatedId === session.userId) {
    return NextResponse.json({ error: "No puedes evaluarte a ti mismo." }, { status: 400 });
  }
  const evaluado = await prisma.user.findFirst({
    where: { id: datos.evaluatedId, storeId: session.storeId, ...PERSON_WHERE },
    select: { id: true, name: true }
  });
  if (!evaluado) return NextResponse.json({ error: "Esa persona no está activa en tu tienda." }, { status: 404 });

  const fecha = new Date(`${datos.date}T00:00:00.000Z`);
  if (Number.isNaN(fecha.getTime())) return NextResponse.json({ error: "Fecha inválida." }, { status: 400 });

  // Solo cuentan los puntos que existen en la lista. Ver `marcadosValidos`.
  const checks = marcadosValidos(datos.checks);
  const score = puntajeRolePlay(checks);

  /*
   * ⚠️ Con guarda de idempotencia: un doble toque o un reintento de red no puede
   * dejar dos role plays iguales en el historial de alguien.
   */
  const sesion = session;
  const resultado = await conIdempotencia(
    {
      clave: claveDeLaPeticion(request),
      storeId: session.storeId,
      userId: session.userId,
      route: "/api/role-plays",
      cuerpo: { ...datos, checks }
    },
    async () => {
      const rp = await prisma.rolePlay.create({
        data: {
          storeId: sesion.storeId,
          evaluatorId: sesion.userId,
          evaluatedId: evaluado.id,
          date: fecha,
          modality: datos.modality,
          checks,
          score,
          didWell: datos.didWell,
          missed: datos.missed,
          improve: datos.improve,
          evaluatorSignature: datos.evaluatorSignature ?? null,
          evaluatedSignature: datos.evaluatedSignature ?? null
        },
        select: { id: true }
      });
      return { status: 201, body: { ok: true, id: rp.id, score } };
    }
  );

  // Una repetición devuelve la respuesta guardada: auditarla de nuevo duplicaría la línea.
  if (resultado.status === 201 && !resultado.repetida) {
    await recordAudit({
      session,
      action: "role-play.create",
      entity: "RolePlay",
      entityId: String((resultado.body as { id?: string }).id ?? ""),
      storeId: session.storeId,
      detail: `${evaluado.name} · ${datos.date} · ${score}%`
    });
  }
  return NextResponse.json(resultado.body, { status: resultado.status });
}
