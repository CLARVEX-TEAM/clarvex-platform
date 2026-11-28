import { accruedCommission } from "@/lib/commission";
import type { CommissionBasis } from "@/lib/commission";
import type { CommissionRule, Role } from "@/lib/types";

export function withAccruedCommission<T extends {
  sales: number;
  goal: number;
  commissionMinimum: number | null;
  commissionAmount: number;
  commissionPercent: number;
  role: Role;
}>(item: T, rules: CommissionRule[], basis: CommissionBasis): T {
  if (item.commissionAmount !== 0 || item.commissionPercent !== 0) return item;
  const computed = accruedCommission({
    sales: item.sales,
    goal: item.goal,
    minimum: item.commissionMinimum,
    rules,
    role: item.role,
    basis
  });
  return { ...item, commissionAmount: computed.amount, commissionPercent: computed.percent };
}
