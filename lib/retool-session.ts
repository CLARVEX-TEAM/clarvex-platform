import type { Session } from "@/lib/session-token";
import type { Role } from "@/lib/types";

export function retoolManagerSession(storeId: string, actor?: string, role: Role = "GERENTE"): Session {
  return {
    userId: actor ? `retool:${actor}` : "retool-manager",
    storeId,
    role,
    name: "Gerencia Retool",
    employeeNumber: "",
    platformAdmin: false
  };
}
