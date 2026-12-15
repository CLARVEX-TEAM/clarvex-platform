/**
 * Feedback del equipo por WhatsApp: los textos y las reglas, sin base de datos.
 *
 * Gerencia manda a cada asesor un mensaje de disculpa por la semana de avisos
 * y le pide su opinión. Con el pedido abierto, cada mensaje se clasifica: la
 * opinión se guarda y la pregunta la contesta el bot. Ver `lib/feedback-equipo-db.ts` y `scripts/pedir-feedback-equipo.ts`.
 *
 * Va aparte de la parte con Prisma para poder probarlo: `lib/prisma` lanza
 * fuera de la configuración de integración.
 */

/** RetailAlertLog: a quién se le pidió feedback y cuándo. */
export const ALERTA_PEDIDO = "FEEDBACK_EQUIPO_PEDIDO";
/** RetailAlertLog: a quién ya se le agradeció, una fila por pedido. */
export const ALERTA_GRACIAS = "FEEDBACK_EQUIPO_GRACIAS";
/** AuditLog: cada mensaje de feedback, con su texto. */
export const ACCION_FEEDBACK = "feedback.equipo";

/**
 * ⚠️ Tres días, no para siempre. Pasado eso, lo que escriba vuelve al bot de
 * siempre: si no, una pregunta de su horario de dentro de un mes se guardaría
 * como opinión y nadie la contestaría.
 */
export const VENTANA_FEEDBACK_MS = 3 * 24 * 3_600_000;

/**
 * El buzón de la app, abierto a toda la tienda. Las fechas son de Monterrey.
 * `ORIGEN_APP` va en `AuditLog.entityId`; en las de WhatsApp ahí va su pedido.
 */
export const PERIODO_APP = { desde: "2026-12-15T00:00:00-06:00", hasta: "2026-12-23T00:00:00-06:00" };
export const ORIGEN_APP = "app";
export const LARGO_OPINION = 2000;

export function opinionAbierta(ahora: Date = new Date()): boolean {
  return ahora >= new Date(PERIODO_APP.desde) && ahora < new Date(PERIODO_APP.hasta);
}

export function primerNombre(nombre: string | null | undefined): string {
  const limpio = (nombre ?? "").trim().split(/\s+/)[0] ?? "";
  if (!limpio) return "";
  return limpio.charAt(0).toLocaleUpperCase("es-MX") + limpio.slice(1).toLocaleLowerCase("es-MX");
}

function saludo(nombre: string | null | undefined): string {
  const primero = primerNombre(nombre);
  return primero ? `Hola, ${primero} 👋` : "Hola 👋";
}

export function textoPedido(nombre: string | null | undefined): string {
  return [
    saludo(nombre),
    "Esta semana te llegaron muchos mensajes: cambios de horario, ajustes y varias notificaciones seguidas. Fue por faltas y porque nos faltó comunicación como equipo. Te ofrecemos una disculpa por saturarte; vamos a cuidar que no vuelva a pasar.",
    "Te pedimos algo a cambio: no ignores los avisos. Cuando te llegue uno, léelo, porque es para ti y trae información que necesitas: tu horario, tus metas o un cambio de último momento. Así nos organizamos mejor y evitamos sorpresas.",
    "Aprovecha la herramienta: ahí puedes ver tu horario, tus pendientes y tu avance cuando quieras, sin tener que preguntar.",
    "Detrás de Clarvex Team está *Clarvex Technology*, la empresa que la creó y la sigue mejorando. Somos *Adrián Luna, Israel González, Ángel Martínez y Hannia Valencia*, y lo que nos digas llega directo a nosotros.",
    "Por eso queremos escucharte. Contéstanos aquí mismo, con toda confianza:\n1. ¿Qué te sirve más de los avisos y de la app?\n2. ¿Qué te estorba o te sobra?\n3. ¿Qué mejorarías o qué te gustaría que hiciera?",
    "Escríbelo o mándalo en audio. Si lo que necesitas es consultar tu horario u otra cosa, pregunta como siempre.",
    "Gracias por tu apoyo. 🙌"
  ].join("\n\n");
}

/** `nota` es un renglón personal, por si a alguien hay que aclararle algo. */
export function textoRecordatorio(nombre: string | null | undefined, nota?: string): string {
  return [
    saludo(nombre),
    ...(nota ? [nota] : []),
    "Te recordamos que queremos saber qué piensas de la app y de los avisos. Con una o dos líneas basta: qué te sirve, qué te sobra y qué cambiarías.",
    "Puedes decirlo de dos formas:\n• En la app, en la tarjeta *¿Qué piensas de Clarvex?* de tu inicio.\n• Aquí mismo, por escrito o en audio.",
    "Lo recibe el equipo de Clarvex Technology. Si preguntas otra cosa, el bot te contesta como siempre. ¡Gracias! 🙌"
  ].join("\n\n");
}

export function textoGracias(nombre: string | null | undefined): string {
  const primero = primerNombre(nombre);
  return `¡Gracias${primero ? `, ${primero}` : ""}! 🙌 Tu comentario ya le llegó al equipo de Clarvex Technology. Lo vamos a revisar con calma y te contaremos qué cambiamos gracias a lo que nos dijiste. Si estos días se te ocurre algo más, escríbelo aquí.`;
}

/** ¿Un pedido hecho en `pedidoEn` sigue abierto en `ahora`? */
export function pedidoVigente(pedidoEn: Date, ahora: Date): boolean {
  const transcurrido = ahora.getTime() - pedidoEn.getTime();
  return transcurrido >= 0 && transcurrido <= VENTANA_FEEDBACK_MS;
}

export type TipoDeMensaje = "opinion" | "consulta" | "ambas" | "duda";

/** Lo que contestó la IA. Cualquier cosa rara es «duda». */
export function leerTipoDeMensaje(respuesta: string): TipoDeMensaje {
  const tipo = /"tipo"\s*:\s*"(opinion|consulta|ambas)"/.exec(respuesta)?.[1];
  return (tipo as TipoDeMensaje | undefined) ?? "duda";
}

/**
 * ⚠️ Ante la duda se hacen las DOS cosas. El 14 de diciembre de 2026 alguien
 * preguntó cómo iba en el mes y recibió un «gracias por tu opinión»; al revés,
 * una opinión mandada al bot se pierde sin que nadie se entere.
 */
export function destinoDelMensaje(tipo: TipoDeMensaje): { guardar: boolean; contestaBot: boolean } {
  return { guardar: tipo !== "consulta", contestaBot: tipo !== "opinion" };
}

/** Quien lo marca con «Mi opinión» no necesita que se interprete. */
export function opinionExplicita(texto: string): string | null {
  const match = /^(?:mi\s+opini[oó]n\b[\s:,.¡!–-]*|(?:opini[oó]n|feedback)\s*:\s*)([\s\S]*)$/iu.exec(texto.trim());
  return match?.[1].trim() || null;
}
