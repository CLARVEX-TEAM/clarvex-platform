// Se inserta también en FormTitle de Retool. Mantener la función autocontenida.
export function temporada(ahora = new Date()) {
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

export function saludoDeTemporada(fecha: ReturnType<typeof temporada>, nombre?: string) {
  if (!fecha) return "";
  const saludo = {
    diciembre: "Felices fiestas",
    navidad: "Feliz Navidad",
    cuenta: "Felices fiestas",
    fin: "Feliz fin de año",
    enero: "Feliz Año Nuevo"
  }[fecha];
  const primero = nombre?.trim().split(/\s+/)[0];
  return "¡" + saludo + (primero ? ", " + primero : "") + "!";
}

/** Del 26 de diciembre al 5 de enero la escena navideña cambia a la de Año Nuevo. */
export function esAnioNuevo(fecha: ReturnType<typeof temporada>) {
  return fecha === "cuenta" || fecha === "fin" || fecha === "enero";
}

// Monterrey no cambia de horario desde 2022: siempre va 6 horas detrás de UTC.
const DESFASE = 6 * 3_600_000;
const DIA = 86_400_000;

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
