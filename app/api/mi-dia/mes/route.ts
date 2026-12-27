import { NextResponse } from "next/server";
import { isApiError, requireSession } from "@/lib/api";
import { dashboardDateKey } from "@/lib/dashboard-kpi";
import { resumirMes } from "@/lib/mes-en-curso";
import { prisma } from "@/lib/prisma";
import { getKpiReport } from "@/lib/services/kpi-service";

export const dynamic = "force-dynamic";

/**
 * El mes de quien pregunta, y nada de nadie más.
 *
 * ⚠️ Va aparte de `/api/mi-dia` a propósito: el reporte del mes es la consulta
 * pesada de KPIs, y dentro haría esperar a la pantalla que más se abre.
 */
export async function GET() {
  const session = await requireSession();
  if (isApiError(session)) return session;
  const user = await prisma.user.findFirst({
    where: { id: session.userId, storeId: session.storeId, active: true },
    select: { hasSalesTarget: true, store: { select: { kpisEnabled: true } } }
  });
  const conMeta = Boolean(user?.hasSalesTarget && user.store.kpisEnabled);
  const hoy = dashboardDateKey();
  const mes = conMeta && !session.checklistOnly
    ? resumirMes(await getKpiReport(session, { period: "month", selectedDate: new Date(`${hoy}T00:00:00.000Z`) }), session.role, hoy)
    : null;
  return NextResponse.json({ mes }, { headers: { "Cache-Control": "private, no-store" } });
}
