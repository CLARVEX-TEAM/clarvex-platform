/**
 * Feedback del equipo por WhatsApp: los textos y las reglas, sin base de datos.
 *
 * Gerencia manda a cada asesor un mensaje de disculpa por la semana de avisos
 * y le pide su opinión de la app. Lo que conteste en los días siguientes NO va
 * al bot de siempre: se guarda como feedback y se le agradece UNA vez. Ver
 * `lib/feedback-equipo-db.ts` y `scripts/pedir-feedback-equipo.ts`.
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
    "Gracias por tu apoyo. 🙌"
  ].join("\n\n");
}

export function textoGracias(nombre: string | null | undefined): string {
  const primero = primerNombre(nombre);
  return `¡Gracias${primero ? `, ${primero}` : ""}! 🙌 Tu comentario ya le llegó al equipo de Clarvex Technology. Lo vamos a revisar con calma y te contaremos qué cambiamos gracias a lo que nos dijiste. Si se te ocurre algo más, escríbelo aquí cuando quieras.`;
}

/** ¿Un pedido hecho en `pedidoEn` sigue abierto en `ahora`? */
export function pedidoVigente(pedidoEn: Date, ahora: Date): boolean {
  const transcurrido = ahora.getTime() - pedidoEn.getTime();
  return transcurrido >= 0 && transcurrido <= VENTANA_FEEDBACK_MS;
}
