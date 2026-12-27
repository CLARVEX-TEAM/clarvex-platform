const DIA_MS = 86_400_000;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS_SIN_VIGENCIA = 7;

/**
 * Hasta cuándo vale un comunicado, leído de su propio texto (`YYYY-MM-DD`).
 *
 * Los correos del corporativo lo escriben de muchas formas: «del 10 al 20 de
 * diciembre», «del lunes 07 al domingo 13 de Diciembre del 2026», «hasta el 5 de
 * enero». Si hay varias fechas manda la ÚLTIMA: esconder antes de tiempo una
 * promoción viva es peor que dejarla un día de más. Sin fecha clara, `null`.
 */
export function finDeVigencia(texto: string, publicado: string): string | null {
  const limpio = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const patron = /\b(?:al|hasta(?: el)?)\s+(?:(?:dia|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\s+)?(\d{1,2})\s+(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\.?(?:\s+(?:del?\s+)?(20\d{2}))?/g;
  const base = Date.parse(`${publicado}T00:00:00Z`);
  let ultima: string | null = null;
  for (const [, dia, mes, anio] of limpio.matchAll(patron)) {
    const fecha = (a: number) => new Date(Date.UTC(a, MESES.indexOf(mes!), Number(dia)));
    let fin = fecha(anio ? Number(anio) : new Date(base).getUTCFullYear());
    // «Hasta el 5 de enero» publicado en diciembre es del año que sigue.
    if (!anio && fin.getTime() < base - 60 * DIA_MS) fin = fecha(fin.getUTCFullYear() + 1);
    if (fin.getUTCDate() !== Number(dia)) continue; // 31 de febrero
    const clave = fin.toISOString().slice(0, 10);
    if (!ultima || clave > ultima) ultima = clave;
  }
  return ultima;
}

export type AvisoVigente<T> = T & { vence: string | null };

/**
 * Los que tiene caso enseñar en Mi día: los que siguen vigentes, y los que no
 * dicen hasta cuándo solo mientras no se hayan leído y sean de esta semana. Lo
 * demás sigue en Comunicados.
 */
export function avisosVigentes<T extends { title: string; body: string; date: string; read: boolean }>(
  avisos: T[],
  hoy: string,
  tope = 3
): AvisoVigente<T>[] {
  const reciente = new Date(Date.parse(`${hoy}T00:00:00Z`) - DIAS_SIN_VIGENCIA * DIA_MS).toISOString().slice(0, 10);
  return avisos
    .map((aviso) => ({ ...aviso, vence: finDeVigencia(`${aviso.title}\n${aviso.body}`, aviso.date.slice(0, 10)) }))
    .filter((aviso) => aviso.vence ? aviso.vence >= hoy : !aviso.read && aviso.date.slice(0, 10) >= reciente)
    .sort((a, b) => Number(a.read) - Number(b.read))
    .slice(0, tope);
}
