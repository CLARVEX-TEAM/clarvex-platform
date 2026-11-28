import type { Session } from "@/lib/session-token";

export function retoolManagerSession(storeId: string, actor?: string): Session {
  return {
    userId: actor ? `retool:${actor}` : "retool-manager",
    storeId,
    role: "GERENTE",
    name: "Gerencia Retool",
    employeeNumber: "",
    platformAdmin: false
  };
}
