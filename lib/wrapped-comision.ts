import { buildCommissionPerson } from "@/lib/commission-read";
import { getKpiReport } from "@/lib/services/kpi-service";
import type { Session } from "@/lib/session-token";
import { resumirComisiones, type MesDeComision, type Wrapped } from "@/lib/wrapped";

/**
 * Las comisiones del año de quien pregunta, mes retail por mes retail.
 *
 * ⚠️ No hay fórmula propia: cada mes sale de `getKpiReport` y
 * `buildCommissionPerson`, lo mismo que enseña KPIs → Comisión. Gerencia cobra
 * sobre la venta de tienda; un asesor, sobre la suya.
 *
 * Solo meses CERRADOS: a medio mes la meta ya es la del mes entero y el nivel
 * saldría más bajo de lo que va a ser.
 */
export async function comisionesDelAnio(session: Session, anio: number, hoy: Date): Promise<Wrapped["comision"]> {
  const gerencia = session.role === "GERENTE" || session.role === "SUBGERENTE";
  const { availableRetailMonths } = await getKpiReport(session, { period: "month", selectedDate: hoy });
  const meses: MesDeComision[] = [];
  // Uno por uno a propósito: en paralelo, un solo teléfono ocuparía todas las
  // conexiones a la base.
  for (const mes of availableRetailMonths) {
    const centro = new Date(Date.parse(`${mes.start}T00:00:00Z`) + 14 * 86_400_000);
    if (centro.getUTCFullYear() !== anio || new Date(`${mes.end}T00:00:00Z`) >= hoy) continue;
    const reporte = await getKpiReport(session, { period: "month", selectedDate: new Date(`${mes.start}T00:00:00Z`) });
    const base = gerencia ? reporte.store : reporte.own;
    if (!base) continue;
    const persona = buildCommissionPerson(base, reporte.commissionRules, gerencia ? session.role : "ASESOR", reporte.commissionBasis);
    if (persona.hasMinimum) meses.push({ mes: centro.getUTCMonth(), monto: persona.commissionAmount });
  }
  return resumirComisiones(meses);
}
