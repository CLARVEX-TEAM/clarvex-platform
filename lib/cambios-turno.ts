import { SIN_HORA, textoTurno } from "./whatsapp-mensajes";

/** Un día que cambió. `antes` es `null` si todavía no tenía hora: eso es confirmar, no cambiar. */
export type CambioDelDia = { dia: string; antes: string | null; ahora: string };

type Cambio = { date: Date; antes: unknown; despues: unknown };

function descripcion(fecha: Date, turno: unknown) {
  if (!Array.isArray(turno) || typeof turno[0] !== "string") return null;
  return textoTurno({ fecha, status: turno[0], inicio: turno[1] ?? null, fin: turno[2] ?? null });
}

/** Recibe las modificaciones en orden: varios guardados pueden dejar el turno igual que antes. */
function diasCambiados(filas: Cambio[], alcance: "desdeElAviso" | "ultimoPorDia") {
  const dias = new Map<string, { fecha: Date; antes: string; despues: string }>();
  for (const fila of filas) {
    const dia = fila.date.toISOString().slice(0, 10);
    const antes = descripcion(fila.date, fila.antes);
    const despues = descripcion(fila.date, fila.despues);
    if (antes && despues) dias.set(dia, { fecha: fila.date, antes: alcance === "ultimoPorDia" ? antes : dias.get(dia)?.antes ?? antes, despues });
  }
  return [...dias.values()].filter(d => d.antes !== d.despues)
    .sort((a,b) => a.fecha.getTime() - b.fecha.getTime());
}

/** Los renglones del aviso de WhatsApp. */
export function cambiosDeHorario(filas: Cambio[], alcance: "desdeElAviso" | "ultimoPorDia" = "desdeElAviso") {
  const formato = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
  return diasCambiados(filas, alcance).map(d => formato.format(d.fecha) + " · " + d.antes + " → " + d.despues);
}

/** Lo mismo para «Mi día», sin armar la frase. */
export function cambiosPorDia(filas: Cambio[]): CambioDelDia[] {
  return diasCambiados(filas, "ultimoPorDia").map(d => ({
    dia: d.fecha.toISOString().slice(0, 10),
    antes: d.antes === SIN_HORA ? null : d.antes,
    ahora: d.despues
  }));
}
