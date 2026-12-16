import { cambiosDeHorario } from "@/lib/cambios-turno";
import { NextResponse } from "next/server";
import { requireCron } from "@/lib/cron-auth";
import { resolveMonterreyDate } from "@/lib/cron-time";
import { prisma } from "@/lib/prisma";
import { reconstructRdvWeek } from "@/lib/rdv-week";
import { horasAmPm, horariosDeLaSemana as textoHorarios } from "@/lib/whatsapp-mensajes";
import { tarjetaHorarios } from "@/lib/whatsapp-tarjeta";
import { laboranHoy } from "@/lib/whatsapp-canal";
import {
  PAUSA_MS,
  claveDia,
  domingoDe,
  enviarSemanal,
  esperar,
  horariosDeLaSemana,
  telefonosDe,
  whatsappReemplazaPush
} from "@/lib/whatsapp-semanal";
import { enHorarioDeAvisos } from "@/lib/horario-avisos";

/**
 * «Ya están tus horarios», a cada quien por WhatsApp con su tarjeta, cuando
 * gerencia sube los horarios de esta semana o de la siguiente.
 *
 * ⚠️ **Solo se avisa lo que gerencia PUBLICÓ** (lib/horarios-publicados.ts).
 * Antes salía a los 15 minutos de guardar, y un turno mal puesto le llegaba a la
 * persona antes que la corrección. Corre cada 15 minutos y decide por HUELLA: si
 * el horario ya no es el publicado, o la persona ya lo recibió, no manda nada.
 */

import { ALERTA_AVISADO, ALERTA_PUBLICADO, huellaDe, registrosDe, ultimoPorPersona } from "@/lib/horarios-publicados";
import { enviarUniformesPendientes } from "@/lib/uniformes-aviso";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 7 días: a quien descansa se le guarda el aviso para su siguiente día laboral.
const VENTANA_MS = 7 * 24 * 3_600_000;
const DIA_MS = 86_400_000;

export async function POST(request: Request) {
  const unauthorized = requireCron(request);
  if (unauthorized) return unauthorized;
  if (!whatsappReemplazaPush()) return NextResponse.json({ ok: true, apagado: true });
  if (!enHorarioDeAvisos()) return NextResponse.json({ ok: true, fueraDeHorario: true });

  const { utcDate: hoy } = resolveMonterreyDate();
  const estaSemana = domingoDe(hoy);
  const semanas = [estaSemana, new Date(estaSemana.getTime() + 7 * DIA_MS)];
  const ahora = Date.now();
  const stores = await prisma.store.findMany({ select: { id: true, name: true } });
  const resumen = { tarjeta: 0, texto: 0, push: 0, sinEntrega: 0, sinCambios: 0, sinPublicar: 0, enEspera: 0, semanas: [] as string[] };

  for (const store of stores) {
    await enviarUniformesPendientes(store.id);
    for (const inicio of semanas) {
      const publicado = ultimoPorPersona(await registrosDe(store.id, inicio, ALERTA_PUBLICADO));
      if (publicado.size === 0) continue;
      const { personas } = await horariosDeLaSemana(store.id, inicio);
      const semana = claveDia(inicio);
      resumen.semanas.push(`${store.id}:${semana}`);
      const fin = new Date(inicio.getTime() + 6 * DIA_MS);
      const previos = await registrosDe(store.id, inicio, ALERTA_AVISADO);
      const telefonos = await telefonosDe(personas.map((p) => p.persona.id));
      const laboran = await laboranHoy(personas.map((p) => p.persona.id), hoy);
      let enviados = 0;

      for (const h of personas) {
        const suPublicacion = publicado.get(h.persona.id);
        if (!suPublicacion) continue;
        // Lo tocaron después de publicar, o es una publicación vieja.
        if (huellaDe(suPublicacion) !== h.huella || ahora - suPublicacion.createdAt.getTime() > VENTANA_MS) {
          resumen.sinPublicar += 1;
          continue;
        }
        // Hoy no labora: se le guarda y le llega el siguiente día que labore.
        if (!laboran.has(h.persona.id)) {
          resumen.enEspera += 1;
          continue;
        }
        const huella = `${semana}:${h.huella}`;
        const suyos = previos.filter((p) => p.userId === h.persona.id);
        const previo = suyos[0];
        if (!previo && h.dias.every(d => d.status === "SIN_CAPTURA" || d.status === "TERMINATED")) continue;
        if (huellaDe(previo) === h.huella) {
          resumen.sinCambios += 1;
          continue;
        }
        const clave = suyos.some(p => p.periodKey === huella) ? huella + ":" + previo.id : huella;
        const cambios = previo ? cambiosDeHorario(await prisma.cambioTurno.findMany({
          where: { storeId: store.id, userId: h.persona.id, date: { gte: inicio, lte: fin }, createdAt: { gt: previo.createdAt } },
          orderBy: { id: "asc" }
        })) : [];
        const detalle = cambios.length ? "\n\n*Qué cambió*\n" + horasAmPm(cambios.join("\n")) : "";
        // La semana retail de la tienda (domingo a sábado), numerada como en el RDV.
        const base = { nombre: h.persona.name, semana: reconstructRdvWeek(inicio).weekNumber, inicio, fin, dias: h.dias, actualizacion: suyos.length > 0 };
        if (enviados > 0) await esperar(PAUSA_MS);
        const via = await enviarSemanal({
          userId: h.persona.id,
          telefonos,
          texto: textoHorarios({ ...base, conTarjeta: true }) + detalle,
          textoSinTarjeta: textoHorarios(base) + detalle,
          tarjeta: () => tarjetaHorarios({ ...base, tienda: store.name }),
          nombreArchivo: `horarios-${semana}.png`,
          push: {
            title: base.actualizacion ? "🔄 Se actualizó tu horario" : "🗓️ Ya están tus horarios",
            body: "Ya puedes ver tu semana en Horarios.",
            tag: `horarios-${semana}`,
            url: "/horarios"
          }
        });
        resumen[via] += 1;
        if (via === "sinEntrega") continue;
        enviados += 1;
        await prisma.retailAlertLog.create({ data: { storeId: store.id, userId: h.persona.id, periodKey: clave, alertType: ALERTA_AVISADO } });
      }
    }
  }

  return NextResponse.json({ ok: true, ...resumen });
}
