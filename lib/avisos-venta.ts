/**
 * Personas que NO reciben avisos de su venta: cierre del día, resumen de la
 * mañana, alerta de mediodía, meta alcanzada, resumen semanal, metas de la
 * semana y cierre de la semana. Por WhatsApp y por notificación.
 *
 * Es para quien está en la plantilla pero no vende —el apoyo de temporada—: a
 * esa persona le llegaba cada noche «tu cierre» con venta en cero, y eso no
 * informa, solo molesta. Horarios, comunicados, pendientes y cumpleaños le
 * siguen llegando: eso sí es suyo.
 *
 * `AVISOS_VENTA_EXCLUIR` lleva números de empleado separados por coma.
 *
 * ⚠️ Se lee AL DECIDIR, no al cargar el módulo: PM2 recarga con --update-env y
 * un valor congelado arriba se quedaría con el del arranque para siempre.
 */
export function excluidosDeAvisosDeVenta(env: Record<string, string | undefined> = process.env): string[] {
  return (env.AVISOS_VENTA_EXCLUIR ?? "")
    .split(",")
    .map((numero) => numero.trim())
    .filter(Boolean);
}

/** Fragmento de `where` de Prisma para dejarlas fuera de la consulta. */
export function conAvisosDeVenta(env: Record<string, string | undefined> = process.env): { employeeNumber?: { notIn: string[] } } {
  const fuera = excluidosDeAvisosDeVenta(env);
  return fuera.length > 0 ? { employeeNumber: { notIn: fuera } } : {};
}
