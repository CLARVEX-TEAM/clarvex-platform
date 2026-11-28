/**
 * Los dos candados de `/api/*` que dependen de QUIÉN es la sesión, no de si
 * existe: el teléfono kiosko de la tienda y la demo pública.
 *
 * Viven solo en el middleware --`requireSession` no los repite--, así que una
 * ruta que el middleware deje pasar sin mirarlos queda abierta para los dos.
 * Pasó el 27 de noviembre de 2026: al abrir ~45 rutas a Retool por la lista de
 * captura, el kiosko pudo escribir comunicados y la demo --que se abre sin PIN--
 * pudo escribir en la tienda demo y gastar IA.
 *
 * Por eso esto se aplica a TODA petición con sesión, incluidas las rutas de
 * captura. Retool llama sin cookie y con el secreto en `Authorization`, que no
 * es un token de sesión: para él la sesión es `null` y nada de esto le toca.
 *
 * Sin dependencias de Next a propósito: es lo que se puede probar.
 */

export type SesionParaCandado = { checklistOnly?: boolean; demo?: boolean };

/** Rutas que el kiosko SÍ puede usar. Todo lo demás de `/api` se le corta. */
function permitidaAlKiosko(pathname: string, method: string): boolean {
  if (pathname.startsWith("/api/checklist")) return true;
  if (pathname.startsWith("/api/auth/")) return true;
  // Consultar si hay APK nueva; la ruta firma su propio enlace de descarga.
  if (pathname === "/api/app/version" && method === "GET") return true;
  // Identidad nativa y FCM son parte del propio kiosko.
  if (pathname.startsWith("/api/app/native/") || pathname === "/api/push/device") return true;
  /*
   * La asistencia de AXO: el kiosko es el aparato a la mano al abrir la tienda.
   * ⚠️ Ruta EXACTA, no prefijo: `/api/attendance` escribe el banco de minutos.
   */
  if (pathname === "/api/attendance-axo") return true;
  return false;
}

/**
 * Devuelve por qué se corta la petición, o `null` si puede seguir.
 * `kiosko` → 403 «Sin permiso.»; `demo` → 403 «solo lectura».
 */
export function candadoDeSesionEnApi(session: SesionParaCandado, pathname: string, method: string): "kiosko" | "demo" | null {
  if (session.checklistOnly && !permitidaAlKiosko(pathname, method)) return "kiosko";
  // Se permite /api/auth para poder cerrar la sesión demo.
  if (session.demo && method !== "GET" && !pathname.startsWith("/api/auth/")) return "demo";
  return null;
}
