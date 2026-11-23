import { textoTurno } from "./whatsapp-mensajes";

type Cambio = { date: Date; antes: unknown; despues: unknown };

function descripcion(fecha: Date, turno: unknown) {
  if (!Array.isArray(turno) || typeof turno[0] !== "string") return null;
  return textoTurno({ fecha, status: turno[0], inicio: turno[1] ?? null, fin: turno[2] ?? null });
}

/** Recibe las modificaciones en orden: varios guardados pueden dejar el turno igual que antes. */
export function cambiosDeHorario(filas: Cambio[], alcance: "desdeElAviso" | "ultimoPorDia" = "desdeElAviso") {
  const dias = new Map<string, { fecha: Date; antes: string; despues: string }>();
  for (const fila of filas) {
    const dia = fila.date.toISOString().slice(0, 10);
    const antes = descripcion(fila.date, fila.antes);
    const despues = descripcion(fila.date, fila.despues);
    if (antes && despues) dias.set(dia, { fecha: fila.date, antes: alcance === "ultimoPorDia" ? antes : dias.get(dia)?.antes ?? antes, despues });
  }
  const formato = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
  return [...dias.values()].filter(d => d.antes !== d.despues)
    .sort((a,b) => a.fecha.getTime() - b.fecha.getTime())
    .map(d => formato.format(d.fecha) + " · " + d.antes + " → " + d.despues);
}
