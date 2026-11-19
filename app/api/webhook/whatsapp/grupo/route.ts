import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { enviarAvisoPorWhatsApp } from "@/lib/whatsapp-aviso";
import { descargarMediaDeWhatsApp, enviarMediaPorWhatsApp } from "@/lib/whatsapp-media";
import { diezDigitosDelRemitente } from "@/lib/whatsapp-telefono";
import { telefonosDeGerencia } from "@/lib/bot-pendientes";
import {
  AVISO_EN_GRUPO,
  avisoAGerencia,
  avisoAlAutor,
  extraerMensajeDeGrupo,
  groseriaEn,
  tocaAvisarEnGrupo,
  type MensajeDeGrupo,
  type Veredicto
} from "@/lib/moderacion-grupo";
import { juzgarImagen, juzgarTexto } from "@/lib/moderacion-grupo-ia";

/**
 * Moderador del grupo de WhatsApp de la tienda. n8n (`waconf002`) reenvía aquí
 * cada mensaje del grupo; si es inapropiado, el bot lo BORRA para todos, avisa
 * en el grupo (sin nombrar a nadie), le explica en privado a quien lo mandó y le
 * manda a gerencia qué se borró y por qué, para poder corregir el criterio.
 *
 * ⚠️ Solo funciona si el número del bot es ADMINISTRADOR del grupo: WhatsApp no
 * deja borrar mensajes ajenos a nadie más. Si el borrado falla, NO se avisa al
 * grupo ni al autor (el mensaje sigue ahí) y gerencia se entera.
 *
 * `WA_MODERAR_GRUPO=0` lo apaga sin tocar n8n.
 *
 * Seguridad: header `x-webhook-secret` = WA_WEBHOOK_SECRET. Siempre 200 para que
 * Evolution/n8n no reintenten en bucle.
 */

export const dynamic = "force-dynamic";

const STORE_ID = process.env.KIMI_STORE_ID ?? "clarvex-demo-store";

async function borrarParaTodos(m: MensajeDeGrupo): Promise<boolean> {
  const baseUrl = process.env.WHATSAPP_EVOLUTION_URL?.replace(/\/$/, "");
  const apiKey = process.env.WHATSAPP_EVOLUTION_API_KEY;
  const instance = encodeURIComponent(process.env.WHATSAPP_EVOLUTION_INSTANCE ?? "tienda");
  if (!baseUrl || !apiKey) return false;
  try {
    const res = await fetch(`${baseUrl}/chat/deleteMessageForEveryone/${instance}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", apikey: apiKey },
      body: JSON.stringify({ id: m.id, fromMe: false, remoteJid: m.grupoJid, participant: m.participante }),
      signal: AbortSignal.timeout(10_000)
    });
    if (!res.ok) {
      const detalle = await res.text().catch(() => "");
      console.error(`[moderacion-grupo] Evolution respondió ${res.status} al borrar: ${detalle.slice(0, 300)}`);
    }
    return res.ok;
  } catch (error) {
    console.error("[moderacion-grupo] no se pudo borrar", error instanceof Error ? error.message : error);
    return false;
  }
}

async function juzgar(m: MensajeDeGrupo): Promise<{ veredicto: Veredicto | null; base64: string | null }> {
  // La lista primero: es instantánea, gratis y no se equivoca con una palabrota.
  const palabra = m.texto ? groseriaEn(m.texto) : null;
  if (palabra) return { veredicto: { borrar: true, motivo: "tenía groserías" }, base64: null };

  if (m.tipo === "texto") {
    // Un «ok» o un emoji solo no vale una llamada.
    const sinEspacios = (m.texto ?? "").replace(/\s/g, "");
    if (sinEspacios.length < 3) return { veredicto: null, base64: null };
    return { veredicto: await juzgarTexto(m.texto ?? ""), base64: null };
  }
  if (m.tipo === "video") {
    if (m.miniatura) return { veredicto: await juzgarImagen(m.miniatura, "image/jpeg", "la miniatura de un video", m.texto), base64: null };
    return { veredicto: m.texto ? await juzgarTexto(m.texto) : null, base64: null };
  }
  const base64 = await descargarMediaDeWhatsApp(m.mediaMessage);
  if (!base64) return { veredicto: m.texto ? await juzgarTexto(m.texto) : null, base64: null };
  const queEs = m.tipo === "sticker" ? "un sticker" : "una foto";
  return { veredicto: await juzgarImagen(base64, m.mediaMime, queEs, m.texto), base64 };
}

export async function POST(request: Request) {
  try {
    const secret = request.headers.get("x-webhook-secret") ?? "";
    const esperado = process.env.WA_WEBHOOK_SECRET ?? "";
    if (!esperado || secret !== esperado) {
      return NextResponse.json({ ok: false, error: "no autorizado" }, { status: 401 });
    }
    if (process.env.WA_MODERAR_GRUPO === "0") return NextResponse.json({ ok: true, apagado: true });

    const grupoJid = process.env.WHATSAPP_ANNOUNCE_GROUP_JID ?? "";
    const m = extraerMensajeDeGrupo((await request.json()) as unknown, grupoJid);
    if (!m) return NextResponse.json({ ok: true, ignorado: true });

    const { veredicto, base64 } = await juzgar(m);
    if (!veredicto?.borrar) return NextResponse.json({ ok: true, accion: "permitido", juzgado: Boolean(veredicto) });

    const borrado = await borrarParaTodos(m);

    const diez = diezDigitosDelRemitente(m.participante, m.participanteAlt);
    const filas = diez
      ? await prisma.$queryRaw<Array<{ phone: string; name: string | null }>>`
          SELECT up.phone, u.name FROM "UserPhone" up JOIN "User" u ON u.id = up."userId"
          WHERE RIGHT(up.phone, 10) = ${diez} LIMIT 1`
      : [];
    const autor = filas[0] ?? null;
    const nombre = autor?.name ?? m.pushName ?? "Alguien";

    const aviso = avisoAGerencia({ nombre, tipo: m.tipo, motivo: veredicto.motivo, texto: m.texto, borrado });
    for (const g of await telefonosDeGerencia(STORE_ID)) {
      // La foto va adjunta para poder juzgar si el bot se pasó. Un sticker no:
      // WhatsApp no lo pinta bien como imagen, y el motivo ya dice qué era.
      const conFoto =
        m.tipo === "imagen" && base64
          ? await enviarMediaPorWhatsApp({ phone: g.phone, mediaUrl: base64, caption: aviso, mimetype: m.mediaMime, fileName: "borrada.jpg" })
          : false;
      if (!conFoto) await enviarAvisoPorWhatsApp({ phone: g.phone, text: aviso });
    }

    if (borrado) {
      if (autor) await enviarAvisoPorWhatsApp({ phone: autor.phone, text: avisoAlAutor(veredicto.motivo) });
      if (tocaAvisarEnGrupo(m.participante)) await enviarAvisoPorWhatsApp({ phone: m.grupoJid, text: AVISO_EN_GRUPO });
    }

    return NextResponse.json({ ok: true, accion: borrado ? "borrado" : "no_se_pudo_borrar", tipo: m.tipo });
  } catch (error) {
    console.error("[webhook/whatsapp/grupo]", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: true, error: true });
  }
}
