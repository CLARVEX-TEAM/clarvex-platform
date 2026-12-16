import { NextResponse } from "next/server";
import { isApiError, requireSession } from "@/lib/api";
import { todayInMonterrey } from "@/lib/mexico-timezone";
import { prisma } from "@/lib/prisma";
import { ADVISOR_WHERE } from "@/lib/store-people";
import { firstName } from "@/lib/weekly-close";
import { anioDelWrapped, construirWrapped, ventanaDeConsulta, wrappedVisible } from "@/lib/wrapped";

export const dynamic = "force-dynamic";

/** El Wrapped de quien pregunta. Nunca acepta el de otra persona. */
export async function GET() {
  const session = await requireSession();
  if (isApiError(session)) return session;
  const headers = { "Cache-Control": "private, no-store" };
  if (!wrappedVisible(session)) return NextResponse.json({ abierto: false, wrapped: null }, { headers });

  const hoy = todayInMonterrey();
  const anio = anioDelWrapped(hoy);
  const este = ventanaDeConsulta(anio);
  const anterior = ventanaDeConsulta(anio - 1);
  const { storeId, userId } = session;
  const include = { user: { select: { name: true, role: true, photoUrl: true } } } as const;

  const [propias, equipo, asistencia] = await Promise.all([
    prisma.kpi.findMany({ where: { storeId, userId, date: { gte: anterior.desde, lte: este.hasta } }, include }),
    session.role === "ASESOR"
      ? prisma.kpi.findMany({ where: { storeId, user: ADVISOR_WHERE, date: { gte: este.desde, lte: este.hasta } }, include })
      : [],
    prisma.attendance.findMany({
      where: { storeId, userId, date: { gte: este.desde, lte: este.hasta } },
      select: { date: true, status: true, minutesLate: true }
    })
  ]);

  const wrapped = construirWrapped({ anio, hoy, userId, nombre: firstName(session.name), propias, equipo, asistencia });
  return NextResponse.json({ abierto: true, wrapped }, { headers });
}
