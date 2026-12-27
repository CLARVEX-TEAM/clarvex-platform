import { buildCommissionPerson } from "@/lib/commission-read";
import type { KpiReport } from "@/lib/services/kpi-service";
import type { Role } from "@/lib/types";

/** Cómo va el mes de quien pregunta, para la tarjeta «Tu mes» de Mi día. */
export type MesEnCurso = {
  /** `tienda` para gerencia: su comisión sale de la venta de la tienda. */
  alcance: "propio" | "tienda";
  etiqueta: string | null;
  /** Último día del mes retail, `YYYY-MM-DD`. */
  cierra: string;
  venta: number;
  meta: number;
  /** `null` si la tienda no tiene reglas o falta la referencia del mes. */
  comision: {
    monto: number;
    /** Tasa actual; 0 cuando el nivel paga un importe fijo. */
    porcentaje: number;
    /** `null` en el nivel más alto. */
    siguiente: { venta: number; monto: number } | null;
  } | null;
};

/**
 * ⚠️ No hay fórmula propia: la venta y la meta son las de KPIs (`getKpiReport`)
 * y la comisión, la de KPIs → Comisión (`buildCommissionPerson`).
 *
 * `null` si el mes que resolvió el reporte no contiene HOY: el primer domingo de
 * un mes sin capturas, `selectRetailMonth` cae al mes anterior, y la tarjeta
 * enseñaría un mes ya cerrado como si fuera el actual.
 */
export function resumirMes(
  reporte: Pick<KpiReport, "store" | "own" | "commissionRules" | "commissionBasis" | "startDate" | "endDate" | "retailMonthLabel">,
  role: Role,
  hoy: string
): MesEnCurso | null {
  if (!reporte.retailMonthLabel || hoy < reporte.startDate || hoy > reporte.endDate) return null;
  const gerencia = role === "GERENTE" || role === "SUBGERENTE";
  const base = gerencia ? reporte.store : reporte.own;
  if (!base) return null;

  const persona = buildCommissionPerson(base, reporte.commissionRules, gerencia ? role : "ASESOR", reporte.commissionBasis);
  const tieneReglas = reporte.commissionRules.some((regla) => regla.active && regla.role === persona.role);
  const siguiente = persona.nextBracket && !persona.nextBracket.atTop ? persona.nextBracket : null;
  return {
    alcance: gerencia ? "tienda" : "propio",
    etiqueta: reporte.retailMonthLabel,
    cierra: reporte.endDate,
    venta: persona.sales,
    meta: persona.goal,
    comision: persona.hasMinimum && tieneReglas
      ? {
          monto: persona.commissionAmount,
          porcentaje: persona.commissionPercent,
          siguiente: siguiente
            ? {
                venta: siguiente.salesNeeded,
                monto: Math.round((persona.commissionAmount + siguiente.extraCommission) * 100) / 100
              }
            : null
        }
      : null
  };
}
