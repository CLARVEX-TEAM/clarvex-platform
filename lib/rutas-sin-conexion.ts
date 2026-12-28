import { portadaDe, type QuienEntra } from "@/lib/portada";
import { addWeeks, dateKey, startOfWeek } from "@/lib/schedule-week";

/** Las pantallas que se guardan en el teléfono. La que redirija por puesto, el SW la salta. */
const PANTALLAS = [
  "/mi-dia", "/horarios", "/kpis", "/comunicados", "/beneficios", "/uniformes", "/asistencia", "/pendientes",
  "/notificaciones", "/perfil", "/plan", "/conteos", "/conteos/dama", "/todo", "/kudos", "/faltantes", "/solicitudes", "/encuestas", "/login"
];

export function pantallasParaGuardar(quien: QuienEntra, enApp: boolean): { portada: string; rutas: string[] } {
  if (quien.role === "REGIONAL") return { portada: "/regional", rutas: ["/regional", "/login"] };
  const portada = portadaDe(quien, enApp);
  if (quien.checklistOnly) return { portada, rutas: [portada, "/login"] };
  return { portada, rutas: [...new Set([portada, ...PANTALLAS])] };
}

type ReporteKpi = { startDate?: string; endDate?: string; availableRetailMonths?: Array<{ start: string }> };

/**
 * Lo que piden las otras pestañas de KPIs: Por día, Histórico y Recibo. Depende
 * de los periodos que contestó el servidor, por eso va después.
 *
 * Los meses de Recibo se bajan aparte porque casi todos están cerrados.
 */
export function consultasDePestanas(reportes: ReporteKpi[]): { siempre: string[]; meses: string[] } {
  const periodos = reportes.filter((r) => r.startDate && r.endDate);
  const meses = reportes.flatMap((r) => r.availableRetailMonths ?? []);
  return {
    siempre: [...new Set([
      ...periodos.map((r) => `/api/kpis/dias?start=${r.startDate}&end=${r.endDate}`),
      "/api/kpis/history?weeks=12"
    ])],
    meses: [...new Set(meses.map((mes) => `/api/kpis?period=month&date=${mes.start}`))]
  };
}

/** Los conteos los hace todo el equipo. El celular de la tienda no: `lib/candados-api.ts` se los niega. */
export const CONSULTAS_DE_CONTEO = ["/api/conteos", "/api/conteos/tags", "/api/conteos/diario?section=DAMA"];

/**
 * Las consultas que se bajan por adelantado, para que Horarios o KPIs abran sin
 * señal aunque hoy nadie los haya visto.
 *
 * ⚠️ **La dirección tiene que ser IDÉNTICA a la que pide la pantalla**, con sus
 * parámetros en el mismo orden: la copia se busca por dirección completa.
 */
export function consultasParaGuardar(quien: { id: string; kpis: boolean }, hoy: Date): string[] {
  const semana = startOfWeek(hoy);
  const horario = (inicio: Date) => `/api/schedules?${new URLSearchParams({ weekStart: dateKey(inicio), userId: quien.id, companeros: "1" })}`;
  const fecha = dateKey(new Date(Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())));
  return [
    horario(semana),
    horario(addWeeks(semana, 1)),
    "/api/shift-requests",
    ...(quien.kpis ? [
      `/api/kpis?period=week&date=${fecha}`,
      // La pantalla se recoloca en el primer día de la semana y vuelve a preguntar.
      `/api/kpis?period=week&date=${dateKey(semana)}`,
      `/api/kpis?period=month&date=${fecha}`,
      "/api/kpi-targets",
      "/api/mi-dia/mes"
    ] : []),
    "/api/beneficios",
    "/api/uniforms",
    "/api/kudos",
    "/api/inventory",
    "/api/surveys",
    "/api/shift-swaps",
    `/api/attendance?month=${fecha.slice(0, 7)}`,
    "/api/notifications"
  ];
}
