import { NextResponse } from "next/server";
import { isApiError, requireSession } from "@/lib/api";
import { requireAdminCapture } from "@/lib/admin-capture-auth";
import { retoolManagerSession } from "@/lib/retool-session";
import { prisma } from "@/lib/prisma";
import type { Session } from "@/lib/session-token";
import type { Role } from "@/lib/types";

export async function requireSessionOrRetool(request: Request, roles?: Role[]): Promise<Session | NextResponse> {
  const session = await requireSession(roles);
  if (!isApiError(session)) return session;
  const unauthorized = requireAdminCapture(request);
  if (unauthorized) return unauthorized;
  const params = new URL(request.url).searchParams;
  const storeId = params.get("storeId");
  if (!storeId) return NextResponse.json({ error: "Tienda inválida." }, { status: 400 });
  const actor = params.get("actor")?.trim().toLowerCase();
  const fallbackRole = params.get("role") === "SUBGERENTE" ? "SUBGERENTE" : "GERENTE";
  if (actor) {
    const user = await prisma.user.findFirst({
      where: { storeId, email: actor, active: true },
      select: { id: true, name: true, employeeNumber: true, role: true }
    });
    if (user) return { ...retoolManagerSession(storeId, actor), userId: user.id, name: user.name, employeeNumber: user.employeeNumber, role: user.role };
  }
  return retoolManagerSession(storeId, actor, fallbackRole);
}
