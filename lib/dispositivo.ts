/*
 * ¿Desde qué aparato llega la visita? Clarvex Team es para el TELÉFONO y la
 * APK; en la computadora la gerencia trabaja en Clarvex One (Retool). Decidido
 * el 4 de diciembre de 2026: computadoras y tabletas no entran, salvo
 * administración de plataforma, que da soporte desde la computadora.
 *
 * ⚠️ **Es un filtro de COMODIDAD, no una frontera de seguridad.** El agente de
 * usuario se falsifica en dos clics. Lo que protege los datos sigue siendo la
 * sesión, el rol y el PIN, exactamente igual que antes.
 *
 * ⚠️ **Sin Prisma ni Next a propósito**: el middleware corre en el borde y esta
 * regla tiene que poder probarse sola.
 */

export type Dispositivo = "app" | "movil" | "tableta" | "escritorio";

/**
 * - `ClarvexApp/` lo añade la APK a su agente (`capacitor.config.ts`); se
 *   compara el PREFIJO, nunca la versión, para no dejar fuera APK viejas.
 * - Una tableta Android NO lleva «Mobile» en el agente; un teléfono Android sí.
 * - El iPad con iPadOS se presenta como Mac de escritorio: cae en
 *   «escritorio», que también se bloquea, así que el resultado es el mismo.
 * - `Sec-CH-UA-Mobile: ?1` lo manda Chrome cuando el aparato es un teléfono.
 */
export function clasificarDispositivo(userAgent: string | null | undefined, chMobile?: string | null): Dispositivo {
  const ua = userAgent ?? "";
  if (ua.includes("ClarvexApp/")) return "app";
  if (/iPad|Tablet|PlayBook|Silk\/|Kindle|Nexus (7|9|10)\b/i.test(ua)) return "tableta";
  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return "tableta";
  if (chMobile === "?1") return "movil";
  if (/iPhone|iPod|Android.*Mobile|Windows Phone|IEMobile|Opera Mini|BlackBerry|webOS/i.test(ua)) return "movil";
  return "escritorio";
}

export type SesionParaDispositivo = { platformAdmin?: boolean; demo?: boolean } | null;

/**
 * ¿Puede seguir esta visita? Teléfono y APK, siempre. Computadora y tableta,
 * solo administración de plataforma y la demostración pública: la demo se
 * enseña en una computadora a quien todavía no tiene la app.
 */
export function dispositivoPermitido(dispositivo: Dispositivo, sesion: SesionParaDispositivo): boolean {
  if (dispositivo === "app" || dispositivo === "movil") return true;
  return sesion?.platformAdmin === true || sesion?.demo === true;
}

/** Página a la que va quien entra desde un aparato que no corresponde. No pasa por el middleware. */
export const RUTA_SOLO_MOVIL = "/solo-movil";
