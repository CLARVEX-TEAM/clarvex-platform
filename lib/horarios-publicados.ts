import { createHash } from "node:crypto";
import { cambiosDeHorario } from "@/lib/cambios-turno";
import { prisma } from "@/lib/prisma";
import { firstName } from "@/lib/weekly-close";
import { grupoDeComunicados } from "@/lib/whatsapp";
import { horasAmPm, horariosDelEquipo } from "@/lib/whatsapp-mensajes";
import { enviarMediaPorWhatsApp } from "@/lib/whatsapp-media";
import { claveDia, horariosDeLaSemana, whatsappReemplazaPush, type HorariosDePersona } from "@/lib/whatsapp-semanal";
import { tarjetaEquipo } from "@/lib/whatsapp-tarjeta";

/**
 * Guardar un horario ya no avisa a nadie: avisa PUBLICARLO.
 *
 * El 15 de diciembre de 2026 se guardó un turno equivocado, a los quince minutos
 * el bot se lo mandó a la persona y la corrección le llegó después. Ahora el
 * aviso sale solo del horario que gerencia revisó y publicó.
 *
 * Se publica por HUELLA y por persona, en la misma tabla de los avisos. Si
 * después de publicar alguien toca el horario, la huella deja de coincidir y el
 * cron no manda nada hasta que se vuelva a publicar.
 */
export const ALERTA_PUBLICADO = "HORARIOS_PUBLICADOS";
export const ALERTA_AVISADO = "WA_HORARIOS_SEMANA";
const DIA_MS = 86_400_000;

type Registro = { id: string; userId: string; periodKey: string; createdAt: Date };

/** La huella va en el segundo trozo: `2026-12-13:<huella>[:<id anterior>]`. */
export const huellaDe = (r: Pick<Registro, "periodKey"> | undefined) => r?.periodKey.split(":")[1];

/** El más reciente de cada persona. Espera las filas de la más nueva a la más vieja. */
export function ultimoPorPersona<T extends { userId: string }>(filas: T[]): Map<string, T> {
  const mapa = new Map<string, T>();
  for (const f of filas) if (!mapa.has(f.userId)) mapa.set(f.userId, f);
  return mapa;
}

/** Cambia si alguien guarda otra cosa entre que se revisa y se publica. */
export function versionDe(personas: Array<{ persona: { id: string }; huella: string }>): string {
  return createHash("sha1")
    .update(personas.map((p) => `${p.persona.id}:${p.huella}`).sort().join("|"))
    .digest("hex")
    .slice(0, 16);
}

const sinNada = (h: HorariosDePersona) => h.dias.every((d) => d.status === "SIN_CAPTURA" || d.status === "TERMINATED");

export async function registrosDe(storeId: string, inicio: Date, alertType: string): Promise<Registro[]> {
  return prisma.retailAlertLog.findMany({
    where: { storeId, alertType, periodKey: { startsWith: `${claveDia(inicio)}:` } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, userId: true, periodKey: true, createdAt: true }
  });
}

export async function estadoDePublicacion(storeId: string, inicio: Date) {
  const fin = new Date(inicio.getTime() + 6 * DIA_MS);
  const [{ personas }, publicados, avisados] = await Promise.all([
    horariosDeLaSemana(storeId, inicio),
    registrosDe(storeId, inicio, ALERTA_PUBLICADO),
    registrosDe(storeId, inicio, ALERTA_AVISADO)
  ]);
  const publicado = ultimoPorPersona(publicados);
  const avisado = ultimoPorPersona(avisados);
  const pendientes = [];
  for (const h of personas) {
    // Lo que se avisó antes de que existiera «Publicar» cuenta como publicado.
    const previo = publicado.get(h.persona.id) ?? avisado.get(h.persona.id);
    if (huellaDe(previo) === h.huella || (!previo && sinNada(h))) continue;
    const cambios = previo
      ? cambiosDeHorario(await prisma.cambioTurno.findMany({
          where: { storeId, userId: h.persona.id, date: { gte: inicio, lte: fin }, createdAt: { gt: previo.createdAt } },
          orderBy: { id: "asc" }
        })).map(horasAmPm)
      : [];
    pendientes.push({ ...h, previo, nueva: !previo, cambios });
  }
  return {
    personas,
    pendientes,
    version: versionDe(personas),
    primeraVez: publicado.size === 0 && avisado.size === 0,
    ultimaPublicacion: publicados[0]?.createdAt ?? null
  };
}

export type ResultadoGrupo = "enviado" | "fallo" | "sin-grupo";

async function mandarTablaAlGrupo(store: { id: string; name: string }, inicio: Date, personas: HorariosDePersona[], cambios: string[] | null): Promise<ResultadoGrupo> {
  const grupo = whatsappReemplazaPush() ? grupoDeComunicados(store.id) : null;
  if (!grupo) return "sin-grupo";
  const fin = new Date(inicio.getTime() + 6 * DIA_MS);
  try {
    const png = await tarjetaEquipo({ tienda: store.name, inicio, fin, personas: personas.filter((h) => !sinNada(h)).map((h) => ({ nombre: h.persona.name, role: h.persona.role, dias: h.dias })) });
    const ok = await enviarMediaPorWhatsApp({
      phone: grupo,
      mediaUrl: png.toString("base64"),
      caption: horariosDelEquipo({ inicio, fin, cambios }),
      mimetype: "image/png",
      fileName: `horarios-${claveDia(inicio)}.png`,
      mencionarTodos: true
    });
    return ok ? "enviado" : "fallo";
  } catch (error) {
    console.error("[horarios-publicados] no se pudo mandar la tabla", error instanceof Error ? error.message : error);
    return "fallo";
  }
}

export async function publicarHorarios(store: { id: string; name: string }, inicio: Date, opciones: { version: string; alGrupo: boolean; soloGrupo?: boolean }) {
  const estado = await estadoDePublicacion(store.id, inicio);
  // Se publica lo que se revisó. Si otra persona guardó entre medias, se vuelve a mirar.
  if (estado.version !== opciones.version) return { ok: false as const, motivo: "cambio" as const };

  if (opciones.soloGrupo) {
    if (estado.pendientes.length > 0) return { ok: false as const, motivo: "sin-publicar" as const };
    return { ok: true as const, personas: 0, grupo: await mandarTablaAlGrupo(store, inicio, estado.personas, null) };
  }

  const semana = claveDia(inicio);
  // El índice único decide: con doble toque, solo uno inserta y solo ese manda la tabla.
  const { count } = await prisma.retailAlertLog.createMany({
    data: estado.pendientes.map((p) => ({
      storeId: store.id,
      userId: p.persona.id,
      alertType: ALERTA_PUBLICADO,
      periodKey: `${semana}:${p.huella}:${p.previo?.id ?? "0"}`
    })),
    skipDuplicates: true
  });
  if (count === 0) return { ok: true as const, personas: 0, grupo: null };

  const cambios = estado.primeraVez ? null : estado.pendientes.flatMap((p) => p.cambios.map((c) => `*${firstName(p.persona.name)}:* ${c}`));
  const grupo = opciones.alGrupo ? await mandarTablaAlGrupo(store, inicio, estado.personas, cambios) : null;
  return { ok: true as const, personas: count, grupo };
}
