import type { Pending, PendingStatus } from "@/lib/types";

export type EstadoDePendiente = "PENDIENTE" | "EN_PROCESO" | "COMPLETADO";

/** Las entregas que mueven un pendiente. Lo que hace falta saber va en la dirección. */
export const RUTA_DE_ESTADO = /^\/api\/pendings\/([^/]+)\/estado\?antes=(\w+)&ahora=(\w+)$/;

const VISIBLE: Record<string, PendingStatus> = { PENDIENTE: "pendiente", EN_PROCESO: "en proceso", COMPLETADO: "completado" };

export function claveDeEstado(estado: PendingStatus): EstadoDePendiente {
  return estado === "en proceso" ? "EN_PROCESO" : estado === "completado" ? "COMPLETADO" : "PENDIENTE";
}

export const rutaDeEstado = (id: string, antes: PendingStatus, ahora: EstadoDePendiente) =>
  `/api/pendings/${id}/estado?antes=${claveDeEstado(antes)}&ahora=${ahora}`;

/** Los pendientes como los dejó la persona, aunque el servidor aún no lo sepa. */
export function conEstadosPorEnviar<T extends Pick<Pending, "id" | "status">>(pendientes: T[], rutas: string[]): T[] {
  if (rutas.length === 0) return pendientes;
  const ultimo = new Map<string, PendingStatus>();
  for (const ruta of rutas) {
    const [, id, , ahora] = RUTA_DE_ESTADO.exec(ruta) ?? [];
    if (id && VISIBLE[ahora]) ultimo.set(id, VISIBLE[ahora]);
  }
  return pendientes.map((pendiente) => ultimo.has(pendiente.id) ? { ...pendiente, status: ultimo.get(pendiente.id)! } : pendiente);
}
