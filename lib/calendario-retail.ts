/**
 * El calendario retail de la empresa: ÚNICA copia de la regla.
 *
 * - Las semanas van de domingo a sábado.
 * - El año arranca el domingo que cae entre el 30 de diciembre y el 5 de enero, y
 *   ahí la semana vuelve a ser la 1.
 * - Los meses son 4-4-5: marzo, junio, septiembre y diciembre llevan cinco semanas.
 *   Cuando el año trae 53, la de más va en enero.
 *
 * Comprobado semana por semana contra el Concentrado de la tienda de 2023 a 2026
 * (2024 es el de 53) y contra los RDV de 2026.
 *
 * ⚠️ NO es la semana ISO. En 2026 dan lo mismo y por eso se usó meses sin que se
 * notara; en 2027 la ISO llama 53 a la primera semana y deja todo el año una abajo.
 *
 * ⚠️ El número de semana solo NO identifica una semana: se repite cada año. Para
 * leer o escribir se usa el rango de fechas.
 */
const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

export type SemanaRetail = {
  /** Año retail: la semana del 27 de diciembre de 2026 es de 2026 completa. */
  anio: number;
  /** 0 = enero, como `getUTCMonth`. */
  mes: number;
  numero: number;
  inicio: Date;
  fin: Date;
};

/** Domingo (medianoche UTC) de la semana que contiene la fecha. */
export function domingoDe(fecha: Date): Date {
  return new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate() - fecha.getUTCDay()));
}

/** Primer domingo del año retail. Entre el 30 de diciembre y el 5 de enero siempre hay uno. */
export function inicioDelAnioRetail(anio: number): Date {
  return domingoDe(new Date(Date.UTC(anio, 0, 5)));
}

export function semanaRetail(fecha: Date): SemanaRetail {
  const inicio = domingoDe(fecha);
  let anio = inicio.getUTCFullYear() + 1;
  while (inicioDelAnioRetail(anio) > inicio) anio -= 1;
  const primera = inicioDelAnioRetail(anio);
  const numero = Math.round((inicio.getTime() - primera.getTime()) / WEEK_MS) + 1;
  const semanas = Math.round((inicioDelAnioRetail(anio + 1).getTime() - primera.getTime()) / WEEK_MS);
  return { anio, mes: mesDe(numero, semanas), numero, inicio, fin: new Date(inicio.getTime() + (6 * DAY_MS)) };
}

function mesDe(numero: number, semanas: number): number {
  // Quitando la semana extra de enero, todos los años quedan en 52.
  const enBase = Math.max(0, numero - 1 - (semanas - 52));
  const trimestre = Math.floor(enBase / 13);
  return (trimestre * 3) + Math.min(2, Math.floor((enBase % 13) / 4));
}

/**
 * A qué semana se refiere un número suelto, sin año.
 *
 * Solo para quien todavía manda el número y no la fecha. Se busca en una ventana de
 * 52 semanas --hasta siete adelante, porque Cuota Justa escribe metas por
 * adelantado-- y ahí cada número aparece una sola vez. `null` si no está, que solo
 * puede pasarle a un año de 53.
 */
export function semanaPorNumero(numero: number, hoy: Date): SemanaRetail | null {
  const actual = domingoDe(hoy).getTime();
  for (let salto = 7; salto > -45; salto -= 1) {
    const semana = semanaRetail(new Date(actual + (salto * WEEK_MS)));
    if (semana.numero === numero) return semana;
  }
  return null;
}

/**
 * La semana que pide una captura: la fecha manda, y si no viene se deduce del número.
 * Si vienen las dos y no son la misma semana, `null`: adivinar escribiría en otra.
 */
export function semanaDeCaptura(pedido: { weekNumber: number; weekStart?: string | null }, hoy: Date): SemanaRetail | null {
  if (!pedido.weekStart) return semanaPorNumero(pedido.weekNumber, hoy);
  const fecha = new Date(`${pedido.weekStart}T00:00:00.000Z`);
  if (Number.isNaN(fecha.getTime())) return null;
  const semana = semanaRetail(fecha);
  return semana.numero === pedido.weekNumber ? semana : null;
}
