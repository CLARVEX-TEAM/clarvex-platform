import type { User } from "@/lib/types";

/**
 * Lo que queda guardado en el teléfono para poder abrir la app sin internet.
 *
 * ⚠️ **Son datos de una persona: venta, comisión y horarios.** Se borran al
 * cerrar sesión, al caducar y cuando entra alguien distinto. Quien guarde algo
 * nuevo en el aparato lo agrega a `borrarCopias`.
 */
const SESION = "clarvex-sesion-v1";
/** Lo contado sin señal. Ver `lib/conteo-pendiente.ts`. */
const CONTEO = "clarvex-conteo-v1";
const AL_DIA = "clarvex-copias-al-dia";
/** Los mismos nombres están en `public/sw.js`, que no puede importar nada. */
const CONSULTAS = "clarvex-datos-v1";
const FOTOS = "clarvex-fotos-v1";
/** Lo que dura una sesión en el servidor (`SESSION_TTL_SECONDS`). */
const VIGENCIA_MS = 7 * 86_400_000;

export function sesionGuardada(ahora = Date.now()): User | null {
  try {
    const copia = JSON.parse(localStorage.getItem(SESION) ?? "null") as { user?: User; at?: number } | null;
    if (!copia?.user?.id || typeof copia.at !== "number") return null;
    return ahora - copia.at < VIGENCIA_MS && ahora >= copia.at - 86_400_000 ? copia.user : null;
  } catch {
    return null;
  }
}

export function guardarSesion(user: User): void {
  // Entró otra persona sin que la anterior cerrara sesión.
  const anterior = sesionGuardada();
  if (anterior && anterior.id !== user.id) borrarConsultas();
  try { localStorage.setItem(SESION, JSON.stringify({ user, at: Date.now() })); } catch { /* sin espacio: se sigue sin copia */ }
}

function borrarConsultas(): void {
  try { localStorage.removeItem(AL_DIA); } catch { /* modo privado */ }
  // Las dos vías: el aviso corta lo que venía en camino; el borrado no depende de que el SW conteste.
  try { navigator.serviceWorker?.controller?.postMessage({ tipo: "borrar-datos" }); } catch { /* sin SW */ }
  if (typeof caches !== "undefined") for (const nombre of [CONSULTAS, FOTOS]) void caches.delete(nombre).catch(() => undefined);
}

export function borrarCopias(): void {
  try { localStorage.removeItem(SESION); localStorage.removeItem(CONTEO); } catch { /* modo privado */ }
  borrarConsultas();
}

/** ¿Hay copia de esta consulta con menos de `ms`? Un mes cerrado no hace falta bajarlo cada vez. */
export async function hayCopiaReciente(ruta: string, ms: number, ahora = Date.now()): Promise<boolean> {
  try {
    const copia = await (await caches.open(CONSULTAS)).match(new URL(ruta, location.origin).href);
    return Boolean(copia) && ahora - Number(copia!.headers.get("X-Clarvex-Guardado")) < ms;
  } catch {
    return false;
  }
}

/** ¿Toca volver a bajar las consultas? Como mucho cada media hora por persona. */
export function tocaPonerAlDia(userId: string, ahora = Date.now()): boolean {
  try {
    const [quien, cuando] = (localStorage.getItem(AL_DIA) ?? "").split("|");
    return quien !== userId || !(ahora - Number(cuando) < 30 * 60_000);
  } catch {
    return false;
  }
}

export function marcarAlDia(userId: string): void {
  try { localStorage.setItem(AL_DIA, `${userId}|${Date.now()}`); } catch { /* modo privado */ }
}
