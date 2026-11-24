import { WEEKDAY_LABEL, type UniformDay } from "./uniforms";

export function diasConCambios(antes: UniformDay[], despues: UniformDay[]): number[] {
  const comparados = new Map(antes.map(d => [d.weekday, d]));
  const campos = ["womanTop", "womanBottom", "manTop", "manBottom", "note"] as const;
  return despues.filter(d => campos.some(k => (comparados.get(d.weekday)?.[k] ?? "").trim() !== (d[k] ?? "").trim()))
    .map(d => d.weekday);
}

export function mensajeUniformes(cambios: number[]) {
  const dias = new Intl.ListFormat("es-MX", { type: "conjunction" }).format(cambios.map(d => WEEKDAY_LABEL[d].toLowerCase()));
  return ["👕 *Uniformes actualizados*", "", "¡Hola, equipo! Les compartimos el horario de uniformes de la tienda.",
    cambios.length === 1 ? "Cambió el uniforme del *" + dias + "*." : "Hay cambios para *" + dias + "*.",
    "", "La imagen incluye la semana completa. También pueden consultar su uniforme en *Mi día*. ¡Gracias, equipo!"].join("\n");
}
