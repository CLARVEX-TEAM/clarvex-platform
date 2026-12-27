import { NextResponse } from "next/server";
import { z } from "zod";
import { isApiError } from "@/lib/api";
import { recordAudit } from "@/lib/audit";
import { destinoDeCaptura, horaDeConteo } from "@/lib/captura-diferida";
import { abrirConteoDiario, candadoDeMarbete, enrolarMarbete } from "@/lib/conteo-diario-db";
import { isDropReason, SECTION_DAMA } from "@/lib/daily-count";
import { dashboardDateKey } from "@/lib/dashboard-kpi";
import { claveDeLaPeticion, conIdempotencia, type Respuesta } from "@/lib/idempotencia-db";
import { prisma } from "@/lib/prisma";
import { requireSessionOrRetool } from "@/lib/retool-auth";

export const dynamic = "force-dynamic";

const comun = {
  /** Quien lo contó. Si hoy está dentro otra persona, no se firma a su nombre. */
  userId: z.string().min(1),
  slot: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  intencion: z.enum(["nuevo", "propio", "ajeno"]),
  contadoEn: z.number()
};
const esquema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("fisico"), ...comun, countId: z.string().min(1), tagId: z.string().min(1), pieces: z.number().int().min(0).max(99_999) }),
  z.object({
    tipo: z.literal("diario"),
    ...comun,
    section: z.string().min(1).max(24).default(SECTION_DAMA),
    /** El día en que se contó: la entrega puede llegar mañana. */
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    number: z.number().int().min(1).max(9_999),
    pieces: z.number().int().min(0).max(99_999).optional(),
    reason: z.string().max(24).nullable().optional(),
    reasonRef: z.string().max(64).nullable().optional()
  })
]);

const fallo = (status: number, error: string): Respuesta => ({ status, body: { error } });

/**
 * POST — un marbete contado sin señal.
 *
 * Va aparte de `/capture` y `/diario` porque sus reglas son otras: aquí la
 * persona no pudo ver lo que contaron los demás. Ver `lib/captura-diferida.ts`.
 *
 * ⚠️ **Llega como FORMULARIO, no como JSON:** es lo que sabe mandar la cola de
 * Android con la app cerrada.
 */
export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;

  let crudo: unknown = null;
  try { crudo = JSON.parse(String((await request.formData()).get("datos") ?? "null")); } catch { /* lo rechaza el esquema */ }
  const leido = esquema.safeParse(crudo);
  if (!leido.success) return NextResponse.json({ error: "Captura inválida." }, { status: 400 });
  const body = leido.data;
  if (body.userId !== session.userId) {
    return NextResponse.json({ error: "Este marbete lo contó otra persona. Que entre con su cuenta y lo reintente." }, { status: 403 });
  }

  const { storeId, userId, name } = session;
  const manager = session.role === "GERENTE" || session.role === "SUBGERENTE";
  const ahora = new Date();

  const resultado = await conIdempotencia(
    { clave: claveDeLaPeticion(request), storeId, userId, route: "/api/conteos/sin-senal", cuerpo: body },
    () => prisma.$transaction(async (tx): Promise<Respuesta> => {
      let count;
      let tag;
      if (body.tipo === "fisico") {
        count = await tx.cycleCount.findFirst({ where: { id: body.countId, storeId } });
        if (!count) return fallo(404, "Ese conteo ya no existe.");
        tag = await tx.cycleCountTag.findFirst({ where: { id: body.tagId, storeId, active: true } });
        if (!tag) return fallo(404, "Ese marbete ya no está en la tienda.");
      } else {
        const hoy = dashboardDateKey();
        const desde = new Date(Date.parse(`${hoy}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
        if (body.date > hoy || body.date < desde) return fallo(400, "Ese día ya no se puede capturar.");
        if (body.reason && !isDropReason(body.reason)) return fallo(400, "Motivo no válido.");
        tag = await tx.cycleCountTag.findFirst({ where: { storeId, number: body.number } });
        if (!tag) return fallo(404, `El marbete ${body.number} no está dado de alta en la tienda.`);
        if (tag.section && tag.section !== body.section) return fallo(409, `El marbete ${body.number} ya es de ${tag.section}.`);
        count = (await abrirConteoDiario(tx, storeId, body.section, body.date)).count;
        if (count.status === "OPEN" && !tag.section) await enrolarMarbete(tx, storeId, body.section, tag.id);
      }
      if (count.status !== "OPEN") return fallo(409, "El conteo se cerró antes de que esto llegara.");

      await candadoDeMarbete(tx, count.id, tag.id);
      const donde = { countId_tagId: { countId: count.id, tagId: tag.id } };
      const renglon = await tx.cycleCountEntry.findUnique({ where: donde });

      const datos: Record<string, unknown> = {};
      let movido = false;
      let slot = body.slot;
      if (body.pieces !== undefined) {
        // En el conteo de dama cualquiera puede corregir, igual que con señal.
        const destino = destinoDeCaptura(renglon, body, manager || body.tipo === "diario");
        if (!destino.ok) return fallo(destino.status, destino.error);
        ({ slot, movido } = destino);
        Object.assign(datos, {
          [`count${slot}`]: body.pieces, [`count${slot}ById`]: userId, [`count${slot}ByName`]: name,
          [`count${slot}At`]: horaDeConteo(body.contadoEn, ahora)
        });
      }
      if (body.tipo === "diario") {
        if (body.reason !== undefined) datos.reason = body.reason;
        if (body.reasonRef !== undefined) datos.reasonRef = body.reasonRef?.trim() || null;
      }
      await tx.cycleCountEntry.upsert({ where: donde, create: { countId: count.id, tagId: tag.id, ...datos }, update: datos });
      return { status: 200, body: { ok: true, slot, movido, marbete: tag.number, countId: count.id } };
    })
  );

  const salida = resultado.body as { movido?: boolean; slot?: number; marbete?: number; countId?: string };
  if (salida.movido && !resultado.repetida) {
    await recordAudit({
      session, storeId, action: "cyclecount.sin-senal.movido", entity: "CycleCount", entityId: salida.countId ?? "",
      detail: `Marbete ${salida.marbete}: contado sin señal como ${body.slot}º, quedó como ${salida.slot}º porque alguien más ya lo había contado`
    });
  }
  return NextResponse.json(resultado.body, { status: resultado.status });
}
