export const ROUTES_WITH_NAV = new Set([
  "/admin",
  "/advisor",
  "/asistencia",
  "/beneficios",
  "/bitacora",
  "/campanas/tailored-help",
  "/capacitacion",
  "/chat",
  "/checklist",
  "/checklist/config",
  "/comunicados",
  "/conteos",
  "/conteos/marbetes",
  "/credencial",
  "/encuestas",
  "/equipo",
  "/faltantes",
  "/horarios",
  "/kpis",
  "/kudos",
  "/manager",
  "/mi-dia",
  "/dispositivos",
  "/notificaciones",
  "/pendientes",
  "/perfil",
  "/plan",
  "/solicitudes",
  "/soporte",
  "/suscripcion",
  "/todo",
  "/uniformes"
]);

// Detalle de un conteo: `/conteos/<id>`. Un tercer segmento ya es la vista de
// impresión, que no lleva barra, así que el patrón se limita a dos.
const COUNT_DETAIL = /^\/conteos\/[^/]+$/;

export function showsBottomNav(pathname: string): boolean {
  return ROUTES_WITH_NAV.has(pathname) || COUNT_DETAIL.test(pathname);
}

/** Superficie web operativa. Las vistas de impresión y el escritorio tienen su diseño. */
export function esPaginaPwa(pathname: string): boolean {
  return showsBottomNav(pathname)
    || /^\/(chat|soporte|recuperar)\/[^/]+$/.test(pathname)
    || ["/datos", "/regional", "/diagnostico", "/conteos/dama", "/login", "/recuperar", "/reset", "/suspendida", "/mantenimiento", "/app", "/seguridad"].includes(pathname);
}
