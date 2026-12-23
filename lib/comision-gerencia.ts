import type { CommissionBasis } from "@/lib/commission";
import { computeReceiptLine, type ReceiptLine } from "@/lib/kpi-view";
import type { CommissionRule, Role } from "@/lib/types";

/**
 * La comisión de CADA persona de gerencia, para la cuenta administrativa.
 *
 * El reporte de KPIs solo arma la comisión de quien pregunta y, del resto,
 * únicamente la de los asesores. Gerente y subgerente comisionan sobre la venta
 * y el mínimo de la TIENDA con el porcentaje de su puesto, así que una persona
 * de gerencia nunca ve la del otro puesto. La cuenta admin entra como un solo
 * puesto y se quedaba sin ver la de Itzel (GERENTE).
 *
 * ⚠️ Esto se enseña SOLO a la administración de plataforma: ver lo que cobra el
 * otro puesto no es algo que gerencia vea hoy, y no se abre por aquí.
 */
export type LineaGerencia = ReceiptLine & { userId: string; role: Role };

export type PersonaGerencia = { id: string; name: string; role: Role; photoUrl: string | null };

const ORDEN: Record<string, number> = { GERENTE: 0, SUBGERENTE: 1 };

export function lineasDeGerencia(
  store: { sales: number; goal: number; commissionMinimum: number | null },
  personas: PersonaGerencia[],
  rules: CommissionRule[],
  basis?: CommissionBasis | null
): LineaGerencia[] {
  return personas
    .filter((persona) => persona.role === "GERENTE" || persona.role === "SUBGERENTE")
    .sort((a, b) => (ORDEN[a.role] ?? 9) - (ORDEN[b.role] ?? 9) || a.name.localeCompare(b.name, "es"))
    .map((persona) => ({
      ...computeReceiptLine({ ...store, userName: persona.name, photoUrl: persona.photoUrl }, persona.role, rules, basis),
      userId: persona.id,
      role: persona.role
    }));
}
