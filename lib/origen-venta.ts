/**
 * De dónde salió la última venta del día y a qué hora.
 *
 * Solo decide y redacta, sin Prisma: la consulta vive en
 * `lib/origen-venta-consulta.ts`.
 *
 * ⚠️ En Power BI hay DOS horas y no son la misma: cuándo leyó Clarvex el informe
 * y de cuándo son los datos del informe. La segunda es la que importa —una
 * lectura de las 8:33 puede traer venta de las 7:00—, así que se dicen las dos.
 */

export type OrigenVenta = {
  fuente: "power-bi" | "pos" | "manual";
  /** Cuándo entró a Clarvex. ISO. */
  actualizadoEn: string;
  /** De cuándo son los datos según Power BI. `null` si la lectura no lo trajo. */
  datosEn: string | null;
};

const HORA = 3600_000;
const MARCA = /\[datos ([0-9T:.Z-]+)\]/;

/** La hora de los datos viaja al final del detalle de `kpi.powerbi`. */
export const marcaDeDatos = (datos: Date | null) => (datos ? ` [datos ${datos.toISOString()}]` : "");

export function datosDeLaMarca(detalle: string | null | undefined): Date | null {
  const iso = detalle?.match(MARCA)?.[1];
  const fecha = iso ? new Date(iso) : null;
  return fecha && !Number.isNaN(fecha.getTime()) ? fecha : null;
}

/**
 * Lee la hora tal como la pinta Power BI («21/12/26 20:05», «12/21/26, 8:05 PM»,
 * «21/12/2026 8:05:12 p. m.»), en hora de Monterrey.
 *
 * ⚠️ El idioma del navegador cambia el orden de día y mes, y no se elige. Se
 * prueban los dos y vale el que caiga en las últimas 48 horas. Sin hora, o si
 * ninguno cae ahí, devuelve `null`: mejor no decirla que inventarla.
 */
export function horaPowerBi(texto: string | null | undefined, ahora: Date): Date | null {
  const m = texto?.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\D{1,12}?(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?/i);
  if (!m) return null;
  const [a, b, anio, minuto] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[5])];
  let hora = Number(m[4]);
  if (m[6]) {
    if (hora < 1 || hora > 12) return null;
    hora = (hora % 12) + (m[6].toLowerCase() === "p" ? 12 : 0);
  }
  if (hora > 23 || minuto > 59) return null;
  const candidatos = [[a, b], [b, a]].flatMap(([dia, mes]) => {
    const local = new Date(Date.UTC(anio < 100 ? 2000 + anio : anio, mes - 1, dia, hora, minuto));
    if (local.getUTCMonth() !== mes - 1 || local.getUTCDate() !== dia) return [];
    // Monterrey es UTC−6 todo el año.
    const instante = local.getTime() + 6 * HORA;
    const atraso = ahora.getTime() - instante;
    return atraso >= -HORA / 6 && atraso <= 48 * HORA ? [instante] : [];
  });
  return candidatos.length ? new Date(Math.max(...candidatos)) : null;
}

/**
 * Elige el origen. `ventaEn` es el sello de la última venta guardada; si ninguna
 * lectura ni corte es tan reciente, alguien la escribió a mano.
 *
 * El corte y la lectura se registran DESPUÉS de escribir la venta, por eso basta
 * con comparar; el segundo de margen solo cubre el redondeo.
 */
export function decidirOrigen({ ventaEn, corteEn, powerBi }: {
  ventaEn: Date | null;
  corteEn: Date | null;
  powerBi: { en: Date; detalle: string | null } | null;
}): OrigenVenta | null {
  if (!ventaEn) return null;
  const esPowerBi = powerBi && (!corteEn || powerBi.en > corteEn);
  const evento = esPowerBi ? powerBi.en : corteEn;
  if (!evento || ventaEn.getTime() > evento.getTime() + 1000) {
    return { fuente: "manual", actualizadoEn: ventaEn.toISOString(), datosEn: null };
  }
  return {
    fuente: esPowerBi ? "power-bi" : "pos",
    actualizadoEn: evento.toISOString(),
    datosEn: esPowerBi ? datosDeLaMarca(powerBi.detalle)?.toISOString() ?? null : null
  };
}

const FUENTE = { "power-bi": "Power BI", pos: "Corte del POS", manual: "Captura manual" } as const;

function hora(iso: string): string {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Monterrey", hour: "numeric", minute: "2-digit", hour12: true
  }).formatToParts(new Date(iso));
  const de = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${de("hour")}:${de("minute")} ${de("dayPeriod") === "AM" ? "a.m." : "p.m."}`;
}

const dia = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { timeZone: "America/Monterrey", day: "numeric", month: "short" }).format(new Date(iso));

/**
 * «Power BI · datos: 8:05 p.m. · leído: 8:33 p.m.»
 * «Corte del POS · 6:24 p.m.»
 *
 * `fecha` (AAAA-MM-DD) es el día de la venta: si se capturó otro día, se dice.
 */
export function textoOrigen(origen: OrigenVenta, fecha: string): string {
  const cuando = (iso: string) => {
    const mismoDia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Monterrey" }).format(new Date(iso)) === fecha;
    return mismoDia ? hora(iso) : `${dia(iso)}, ${hora(iso)}`;
  };
  const fuente = FUENTE[origen.fuente];
  if (origen.datosEn) return `${fuente} · datos: ${cuando(origen.datosEn)} · leído: ${cuando(origen.actualizadoEn)}`;
  if (origen.fuente === "power-bi") return `${fuente} · leído: ${cuando(origen.actualizadoEn)}`;
  return `${fuente} · ${cuando(origen.actualizadoEn)}`;
}
