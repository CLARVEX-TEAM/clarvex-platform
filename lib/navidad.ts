// Monterrey no cambia de horario desde 2022: siempre va 6 horas detrás de UTC.
const DESFASE = 6 * 3_600_000;
const DIA = 86_400_000;

// Se inserta también en FormTitle de Retool. Mantener la función autocontenida.
export function fiestasDecembrinas(ahora = new Date()) {
  const fecha = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Monterrey", month: "2-digit", day: "2-digit"
  }).formatToParts(ahora);
  const mes = Number(fecha.find(p => p.type === "month")?.value);
  const dia = Number(fecha.find(p => p.type === "day")?.value);
  if (mes === 1 && dia <= 5) return "enero";
  if (mes !== 12) return "";
  if (dia === 24 || dia === 25) return "navidad";
  if (dia === 31) return "fin";
  return dia >= 26 ? "cuenta" : "diciembre";
}

/**
 * El resto del año, de día a día (MM-DD) y los dos incluidos. Entre una y otra la app
 * vuelve a su cara normal. Retool lleva su copia en `frontend/utils/navidad.ts`.
 * Cada nombre tiene sus dibujos en `public/branding/temporadas/` y sus colores en
 * `app/temporadas.css`.
 */
export const TEMPORADAS_DEL_ANIO = [
  ["amor", "02-07", "02-14"],
  ["primavera", "03-20", "04-04"],
  ["mama", "05-04", "05-10"],
  ["verano", "06-21", "07-11"],
  ["clases", "08-14", "08-31"],
  ["patria", "09-01", "09-16"],
  ["muertos", "10-25", "11-02"]
] as const;

export type Temporada =
  | ReturnType<typeof fiestasDecembrinas>
  | (typeof TEMPORADAS_DEL_ANIO)[number][0]
  | "buenfin";

/** Día de noviembre del tercer lunes: el puente con el que siempre cae el Buen Fin. */
function tercerLunes(anio: number) {
  const primero = new Date(Date.UTC(anio, 10, 1)).getUTCDay();
  return 15 + ((8 - primero) % 7);
}

export function temporada(ahora = new Date()): Temporada {
  const fiestas = fiestasDecembrinas(ahora);
  if (fiestas) return fiestas;
  const hoy = new Date(ahora.getTime() - DESFASE).toISOString().slice(0, 10);
  const fecha = hoy.slice(5);
  const propia = TEMPORADAS_DEL_ANIO.find(([, desde, hasta]) => fecha >= desde && fecha <= hasta);
  if (propia) return propia[0];
  if (fecha.startsWith("11-")) {
    // Desde el lunes anterior; en 2026 terminó en martes, un día después del puente.
    const dia = Number(fecha.slice(3)) - tercerLunes(Number(hoy.slice(0, 4)));
    if (dia >= -7 && dia <= 1) return "buenfin";
  }
  return "";
}

const SALUDOS: Record<Exclude<Temporada, "">, string> = {
  diciembre: "Felices fiestas",
  navidad: "Feliz Navidad",
  cuenta: "Felices fiestas",
  fin: "Feliz fin de año",
  enero: "Feliz Año Nuevo",
  amor: "Ya viene San Valentín",
  primavera: "Feliz primavera",
  mama: "Ya viene el Día de las Madres",
  verano: "Feliz verano",
  clases: "Con todo en el regreso a clases",
  patria: "Viva México",
  muertos: "Ya viene el Día de Muertos",
  buenfin: "Con todo en el Buen Fin"
};

export function saludoDeTemporada(fecha: Temporada, nombre?: string, ahora = new Date()) {
  if (!fecha) return "";
  const dia = new Date(ahora.getTime() - DESFASE).toISOString().slice(5, 10);
  // El mero día cambia el texto. A las madres se les felicita sin nombre: la banda
  // la ve todo el equipo y no toda persona es mamá.
  if (dia === "05-10") return "¡Feliz Día de las Madres!";
  const saludo = dia === "02-14" ? "Feliz San Valentín"
    : dia === "11-01" || dia === "11-02" ? "Feliz Día de Muertos"
    : SALUDOS[fecha];
  const primero = nombre?.trim().split(/\s+/)[0];
  return "¡" + saludo + (primero ? ", " + primero : "") + "!";
}

/** Del 26 de diciembre al 5 de enero la escena navideña cambia a la de Año Nuevo. */
export function esAnioNuevo(fecha: Temporada) {
  return fecha === "cuenta" || fecha === "fin" || fecha === "enero";
}

/**
 * La marca que lleva la pantalla: "" es la escena navideña, "nuevo" la de Año Nuevo y
 * las demás temporadas llevan su propio nombre.
 */
export function marcaDeTemporada(fecha: Temporada) {
  if (esAnioNuevo(fecha)) return "nuevo";
  return fecha === "diciembre" || fecha === "navidad" ? "" : fecha;
}

/** Milisegundos que faltan para la siguiente medianoche de la tienda. */
export function hastaMedianoche(ahora = Date.now()) {
  return DIA - ((ahora - DESFASE) % DIA);
}

/** Lo que falta para las 12 de la noche del 31, en la hora de la tienda. */
export function cuentaAnioNuevo(ahora = Date.now()) {
  const anio = new Date(ahora - DESFASE).getUTCFullYear() + 1;
  const falta = Math.ceil((Date.UTC(anio, 0, 1) + DESFASE - ahora) / 1000);
  return {
    anio,
    dias: Math.floor(falta / 86_400),
    horas: Math.floor(falta / 3600) % 24,
    minutos: Math.floor(falta / 60) % 60,
    segundos: falta % 60
  };
}
