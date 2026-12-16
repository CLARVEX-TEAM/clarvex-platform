import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminCapture } from "@/lib/admin-capture-auth";
import { resolveMonterreyDate } from "@/lib/cron-time";
import { estadoDePublicacion, publicarHorarios } from "@/lib/horarios-publicados";
import { prisma } from "@/lib/prisma";
import { firstName } from "@/lib/weekly-close";
import { grupoDeComunicados } from "@/lib/whatsapp";
import { domingoDe, whatsappReemplazaPush } from "@/lib/whatsapp-semanal";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Qué falta por avisar de una semana (GET) y publicarla (POST).
 * Publicar es lo que hace que el bot avise: ver `lib/horarios-publicados.ts`.
 */
const semana = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => {
  const d = new Date(`${v}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && d.getUTCDay() === 0;
}, "La semana empieza en domingo.");
const consulta = z.object({ storeId: z.string().min(1).max(64), semana });
const cuerpo = consulta.extend({ version: z.string().min(1).max(64), alGrupo: z.boolean(), soloGrupo: z.boolean().optional() });

const tienda = (id: string) => prisma.store.findUnique({ where: { id }, select: { id: true, name: true } });

export async function GET(request: Request) {
  const noAutorizado = requireAdminCapture(request);
  if (noAutorizado) return noAutorizado;
  const parsed = consulta.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Falta la tienda o la semana." }, { status: 400 });
  const store = await tienda(parsed.data.storeId);
  if (!store) return NextResponse.json({ error: "Tienda no encontrada." }, { status: 404 });

  const estado = await estadoDePublicacion(store.id, new Date(`${parsed.data.semana}T00:00:00.000Z`));
  return NextResponse.json({
    ok: true,
    version: estado.version,
    pendientes: estado.pendientes.map((p) => ({ nombre: firstName(p.persona.name), nueva: p.nueva, cambios: p.cambios })),
    ultimaPublicacion: estado.ultimaPublicacion,
    conGrupo: whatsappReemplazaPush() && Boolean(grupoDeComunicados(store.id))
  });
}

export async function POST(request: Request) {
  const noAutorizado = requireAdminCapture(request);
  if (noAutorizado) return noAutorizado;
  const parsed = cuerpo.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Cuerpo inválido." }, { status: 400 });
  const { storeId, version, alGrupo, soloGrupo } = parsed.data;
  const inicio = new Date(`${parsed.data.semana}T00:00:00.000Z`);
  const store = await tienda(storeId);
  if (!store) return NextResponse.json({ error: "Tienda no encontrada." }, { status: 404 });

  // El aviso solo sale para esta semana y la siguiente: aceptar otra prometería un mensaje que no llega.
  const estaSemana = domingoDe(resolveMonterreyDate().utcDate).getTime();
  if (inicio.getTime() !== estaSemana && inicio.getTime() !== estaSemana + 7 * 86_400_000) {
    return NextResponse.json({ error: "Solo se publica la semana en curso o la siguiente." }, { status: 422 });
  }

  const r = await publicarHorarios(store, inicio, { version, alGrupo, soloGrupo });
  if (!r.ok) {
    return NextResponse.json({
      error: r.motivo === "cambio"
        ? "Alguien guardó otro cambio mientras revisabas. Vuelve a abrir la revisión."
        : "Hay cambios sin publicar. Publícalos antes de mandar la tabla."
    }, { status: 409 });
  }
  return NextResponse.json({ ok: true, personas: r.personas, grupo: r.grupo });
}
