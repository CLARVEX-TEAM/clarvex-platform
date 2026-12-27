/**
 * Un marbete contado sin señal que llega después.
 *
 * ⚠️ **Dos personas pueden contar el mismo marbete sin verse.** Las dos creen
 * hacer el 1er conteo. Con las reglas de «en línea» la segunda se perdería (en el
 * físico responde 403) o borraría a la primera (en el de dama se sobrescribe).
 * Ninguna está mal: son dos conteos independientes, que es justo lo que se busca
 * con el 2º. Por eso la que llega después ocupa el siguiente conteo libre.
 */
export type Conteo = 1 | 2 | 3;

export type Renglon = Partial<Record<`count${Conteo}`, number | null> & Record<`count${Conteo}ById`, string | null>>;

export type Destino =
  | { ok: true; slot: Conteo; movido: boolean }
  | { ok: false; status: 403 | 409; error: string };

/**
 * Qué creía estar haciendo quien contó:
 * `nuevo` llenar un conteo vacío, `propio` corregir uno suyo, `ajeno` corregir
 * uno que veía lleno y era de otra persona.
 */
export type Intencion = "nuevo" | "propio" | "ajeno";

const TODOS: readonly Conteo[] = [1, 2, 3];

/**
 * En qué conteo cae la captura.
 *
 * La intención es lo único que distingue corregir a alguien de no haberse
 * enterado de que contó. Y `propio` sigue a su dueño: si su 1º acabó de 2º
 * porque alguien llegó antes, la corrección va a ese 2º y no encima del ajeno.
 */
export function destinoDeCaptura(
  renglon: Renglon | null,
  captura: { slot: Conteo; intencion: Intencion; userId: string },
  puedeCorregirAjeno: boolean
): Destino {
  const lleno = (slot: Conteo) => (renglon?.[`count${slot}`] ?? null) !== null;
  const suyo = (slot: Conteo) => lleno(slot) && renglon?.[`count${slot}ById`] === captura.userId;
  const { slot, intencion } = captura;

  if (suyo(slot)) return { ok: true, slot, movido: false };
  if (intencion === "propio") {
    const mio = [...TODOS].reverse().find(suyo);
    if (mio !== undefined) return { ok: true, slot: mio, movido: true };
  }
  if (intencion === "ajeno" && lleno(slot)) {
    if (puedeCorregirAjeno) return { ok: true, slot, movido: false };
    return { ok: false, status: 403, error: "Ese conteo lo capturó otra persona; solo gerencia puede corregirlo." };
  }
  // El primero libre: nunca un 2º sin 1º, ni encima de lo que contó alguien más.
  const libre = TODOS.find((otro) => !lleno(otro));
  if (libre === undefined) {
    return { ok: false, status: 409, error: "Ese marbete ya tiene los tres conteos. Revisa con gerencia cuál vale." };
  }
  return { ok: true, slot: libre, movido: libre !== slot };
}

/** La hora en que se contó, sin creerle a un reloj mal puesto. */
export function horaDeConteo(contadoEn: number, ahora: Date, dias = 7): Date {
  const minimo = ahora.getTime() - dias * 86_400_000;
  return contadoEn >= minimo && contadoEn <= ahora.getTime() ? new Date(contadoEn) : ahora;
}
