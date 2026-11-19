/**
 * Moderación del grupo de WhatsApp de la tienda: lo que decide.
 *
 * Aquí NO se toca la red ni la base: es lo que se puede probar. Las llamadas a
 * Haiku y a Evolution viven en `lib/moderacion-grupo-ia.ts` y en la ruta
 * `app/api/webhook/whatsapp/grupo/route.ts`.
 *
 * Criterio (decidido por Adrián el 19 nov 2026, opción «estricta»): se borra lo
 * ofensivo Y también las groserías sueltas, aunque sean de broma.
 *
 * ⚠️ El bot solo puede borrar DESPUÉS de que el mensaje llega, y solo si es
 * administrador del grupo. Nunca impide que se mande.
 */

export type TipoMensajeGrupo = "texto" | "sticker" | "imagen" | "video";

export type MensajeDeGrupo = {
  id: string;
  grupoJid: string;
  /** Quien lo mandó tal como llega (`…@lid`): es lo que pide Evolution para borrar. */
  participante: string;
  /** El mismo remitente como teléfono (`52…@s.whatsapp.net`), cuando viene. */
  participanteAlt: string | null;
  tipo: TipoMensajeGrupo;
  /** El texto, o el pie de la foto/video. */
  texto: string | null;
  /** Para pedir el archivo a Evolution (stickers e imágenes). */
  mediaMessage: unknown | null;
  mediaMime: string;
  /** Miniatura JPEG que trae el propio mensaje: lo único revisable de un video. */
  miniatura: string | null;
  pushName: string | null;
};

/**
 * Saca del evento de Evolution un mensaje del GRUPO indicado, o `null` si no es
 * algo que moderar: otro chat, un mensaje del propio bot (sus comunicados), una
 * encuesta, una reacción o un audio.
 */
export function extraerMensajeDeGrupo(payload: unknown, grupoJid: string): MensajeDeGrupo | null {
  if (!grupoJid || !payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  const event = String(root.event ?? "");
  if (event && !event.toLowerCase().includes("messages")) return null;

  const data = (root.data ?? root) as Record<string, unknown>;
  const key = (data.key ?? {}) as Record<string, unknown>;
  if (String(key.remoteJid ?? "") !== grupoJid) return null;
  if (key.fromMe) return null;
  const id = String(key.id ?? "");
  const participante = String(key.participant ?? "");
  // Sin participante no hay a quién atribuirlo ni forma de borrarlo para todos.
  if (!id || !participante) return null;

  const message = (data.message ?? {}) as Record<string, unknown>;
  const base = {
    id,
    grupoJid,
    participante,
    participanteAlt: key.participantAlt ? String(key.participantAlt) : null,
    pushName: data.pushName ? String(data.pushName) : null,
    mediaMessage: null as unknown | null,
    mediaMime: "image/jpeg",
    miniatura: null as string | null,
    texto: null as string | null
  };
  const conMedia = { key: { id, remoteJid: grupoJid, participant: participante }, message };

  const sticker = message.stickerMessage as Record<string, unknown> | undefined;
  if (sticker) {
    return { ...base, tipo: "sticker", mediaMessage: conMedia, mediaMime: String(sticker.mimetype ?? "image/webp") };
  }
  const imagen = message.imageMessage as Record<string, unknown> | undefined;
  if (imagen) {
    return {
      ...base,
      tipo: "imagen",
      mediaMessage: conMedia,
      mediaMime: String(imagen.mimetype ?? "image/jpeg"),
      texto: imagen.caption ? String(imagen.caption) : null
    };
  }
  const video = message.videoMessage as Record<string, unknown> | undefined;
  if (video) {
    return {
      ...base,
      tipo: "video",
      miniatura: typeof video.jpegThumbnail === "string" && video.jpegThumbnail ? video.jpegThumbnail : null,
      texto: video.caption ? String(video.caption) : null
    };
  }
  const ext = message.extendedTextMessage as Record<string, unknown> | undefined;
  const texto = message.conversation ? String(message.conversation) : ext?.text ? String(ext.text) : null;
  if (texto && texto.trim()) return { ...base, tipo: "texto", texto };
  return null;
}

/**
 * Deja el texto listo para buscar palabras: sin acentos, en minúsculas, con los
 * disfraces de siempre deshechos («p3nd3j0», «pendejooo», «p.u.t.o»).
 */
export function normalizarParaBuscar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[0134@$5]/g, (c) => ({ "0": "o", "1": "i", "3": "e", "4": "a", "@": "a", $: "s", "5": "s" })[c] ?? c)
    // «p.u.t.o», «p u t o»: letras sueltas separadas por un signo se juntan.
    .replace(/\b(\p{L})(?:[\s.\-_*]+(?=\p{L}\b))/gu, "$1")
    // «pendejooo» → «pendejo»: más de dos letras iguales seguidas se reducen a una.
    .replace(/(\p{L})\1{2,}/gu, "$1");
}

/**
 * Groserías que se borran sin preguntarle a la IA. Cada una casa con la PALABRA
 * ENTERA o su inicio, nunca dentro de otra: «computadora» no es «puta» y
 * «vergüenza» no es «verga». Lo que no está aquí lo juzga Haiku.
 */
const GROSERIAS: Array<{ patron: RegExp; palabra: string }> = [
  { patron: /^ching/, palabra: "chingar" },
  { patron: /^pendej/, palabra: "pendejo" },
  { patron: /^verg(a|as|azo|azos|ota|otas|on|uiza|uero)$/, palabra: "verga" },
  { patron: /^put(o|a|os|as|ita|itas|ito|itos|azo|iza|ada|adas|ero)$/, palabra: "puto" },
  { patron: /^putamadre$/, palabra: "puta madre" },
  { patron: /^culer/, palabra: "culero" },
  { patron: /^culos?$/, palabra: "culo" },
  { patron: /^cabron/, palabra: "cabrón" },
  { patron: /^mam(on|ona|ones|onas|ada|adas|es|ar)$/, palabra: "mamar" },
  { patron: /^pinch(e|es|i)$/, palabra: "pinche" },
  { patron: /^jot(o|os|ito)$/, palabra: "joto" },
  { patron: /^maric/, palabra: "maricón" },
  { patron: /^ojet(e|es|a)$/, palabra: "ojete" },
  { patron: /^mierd/, palabra: "mierda" },
  { patron: /^pit(o|os|ote)$/, palabra: "pito" },
  { patron: /^panocha/, palabra: "panocha" },
  { patron: /^estupid/, palabra: "estúpido" },
  { patron: /^idiot/, palabra: "idiota" },
  { patron: /^imbecil/, palabra: "imbécil" },
  { patron: /^(wtf|stfu|fuck|fucking|shit|bitch)$/, palabra: "groserías en inglés" }
];

/** La primera grosería de la lista que aparezca, o `null`. */
export function groseriaEn(texto: string): string | null {
  const palabras = normalizarParaBuscar(texto).split(/[^\p{L}]+/u).filter(Boolean);
  for (const p of palabras) {
    const g = GROSERIAS.find((x) => x.patron.test(p));
    if (g) return g.palabra;
  }
  return null;
}

export type Veredicto = { borrar: boolean; motivo: string };

/**
 * Lee la respuesta de Haiku. ⚠️ Ante una respuesta que no se entiende NO se
 * borra: borrar un mensaje legítimo por un JSON roto es peor que dejar pasar uno.
 */
export function leerVeredicto(texto: string): Veredicto | null {
  const limpio = texto.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const inicio = limpio.indexOf("{");
  const fin = limpio.lastIndexOf("}");
  if (inicio < 0 || fin <= inicio) return null;
  try {
    const j = JSON.parse(limpio.slice(inicio, fin + 1)) as Record<string, unknown>;
    if (typeof j.borrar !== "boolean") return null;
    const motivo = typeof j.motivo === "string" && j.motivo.trim() ? j.motivo.trim().slice(0, 160) : "no cumple las reglas del grupo";
    return { borrar: j.borrar, motivo };
  } catch {
    return null;
  }
}

/**
 * ¿Se avisa en el grupo? Uno por persona cada 10 minutos: si alguien manda diez
 * stickers seguidos, el grupo no puede recibir diez avisos — el aviso se
 * volvería el spam. Se borran los diez igual.
 *
 * ⚠️ Vive en memoria, así que con dos workers de PM2 pueden salir hasta dos.
 */
const ULTIMO_AVISO = new Map<string, number>();
const VENTANA_AVISO_MS = 10 * 60 * 1000;

export function tocaAvisarEnGrupo(participante: string, ahora = Date.now(), memoria = ULTIMO_AVISO): boolean {
  const ultimo = memoria.get(participante);
  if (ultimo !== undefined && ahora - ultimo < VENTANA_AVISO_MS) return false;
  memoria.set(participante, ahora);
  return true;
}

export const AVISO_EN_GRUPO = "🧹 Eliminé un mensaje que no cumple las reglas del grupo. Mantengamos el grupo para temas de la tienda, por favor 🙏";

export function avisoAlAutor(motivo: string): string {
  return `Hola 👋 Eliminé tu mensaje del grupo de la tienda porque ${motivo}.\nEl grupo es de trabajo: nada de groserías, contenido ofensivo ni stickers subidos de tono, aunque sea de broma. ¡Gracias! 🙏`;
}

const NOMBRE_TIPO: Record<TipoMensajeGrupo, string> = { texto: "un mensaje", sticker: "un sticker", imagen: "una foto", video: "un video" };

export function avisoAGerencia(m: { nombre: string; tipo: TipoMensajeGrupo; motivo: string; texto: string | null; borrado: boolean }): string {
  const cita = m.texto ? `\n«${m.texto.slice(0, 300)}»` : "";
  if (!m.borrado) {
    return `⚠️ ${m.nombre} mandó ${NOMBRE_TIPO[m.tipo]} al grupo que debía borrarse (${m.motivo}), pero NO pude borrarlo. ¿El bot sigue siendo administrador del grupo?${cita}`;
  }
  return `🧹 Borré ${NOMBRE_TIPO[m.tipo]} de ${m.nombre} en el grupo: ${m.motivo}.${cita}`;
}
