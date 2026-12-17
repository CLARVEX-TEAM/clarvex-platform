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
  return dia === 31 ? "fin" : "diciembre";
}

export function saludoDeTemporada(fecha: ReturnType<typeof temporada>, nombre?: string) {
  if (!fecha) return "";
  const saludo = {
    diciembre: "Felices fiestas",
    navidad: "Feliz Navidad",
    fin: "Feliz fin de año",
    enero: "Feliz Año Nuevo"
  }[fecha];
  const primero = nombre?.trim().split(/\s+/)[0];
  return "¡" + saludo + (primero ? ", " + primero : "") + "!";
}
