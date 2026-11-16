/**
 * Leer la respuesta de una API propia sin enseñarle a nadie un error técnico.
 *
 * ⚠️ **Por qué existe.** Varias pantallas hacían `await response.json()` ANTES
 * de mirar `response.ok`. Cuando quien contesta no es la app sino el proxy
 * --un 502 durante un despliegue, un worker reiniciándose-- el cuerpo es HTML,
 * `json()` revienta y la persona leía `Unexpected token '<'…`, en inglés, en el
 * teléfono de la tienda. Y en otras ese mismo caso se contaba como «sin
 * conexión», que manda a buscar la señal cuando el problema es del servidor.
 */

/** El cuerpo como JSON, o `{}` si no lo es. Nunca lanza. */
export async function leerJson<T extends object>(response: Response): Promise<Partial<T> & { error?: string }> {
  try {
    const datos: unknown = await response.json();
    return datos && typeof datos === "object" ? (datos as Partial<T> & { error?: string }) : {};
  } catch {
    return {};
  }
}

/**
 * Qué decirle a la persona cuando la API contestó que no.
 *
 * Manda el `error` del servidor si lo trae, que es el que sabe qué pasó; si no,
 * se distingue lo que pide cosas distintas de quien lo vive.
 */
export function mensajeDeFallo(response: Response, datos: { error?: string }, base: string): string {
  if (datos.error) return datos.error;
  if (response.status === 401) return `${base} Tu sesión se cerró: vuelve a entrar.`;
  if (response.status >= 500) return `${base} El servidor no respondió bien; inténtalo en un minuto.`;
  return base;
}

/** Cuando el `fetch` ni siquiera salió. */
export function sinConexion(base: string): string {
  return `${base} No hay conexión: vuelve a intentarlo cuando haya señal.`;
}
