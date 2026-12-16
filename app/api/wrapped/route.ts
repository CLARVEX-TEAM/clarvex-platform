import { NextRequest, NextResponse } from "next/server";
import { isApiError, requireSession } from "@/lib/api";
import { todayInMonterrey } from "@/lib/mexico-timezone";
import { prisma } from "@/lib/prisma";
import { ADVISOR_WHERE } from "@/lib/store-people";
import { firstName } from "@/lib/weekly-close";
import { comisionesDelAnio } from "@/lib/wrapped-comision";
import { anioDelWrapped, comisionesVisibles, construirWrapped, ventanaDeConsulta, wrappedVisible } from "@/lib/wrapped";

export const dynamic = "force-dynamic";

/**
 * El Wrapped de quien pregunta. Nunca acepta el de otra persona.
 *
 * `?tarjeta=1` es lo que pide el inicio: solo dice si hay algo que contar, para
 * no recorrer el año entero cada vez que alguien abre la app.
 */
export async function GET(request: NextRequest) {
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

  if (request.nextUrl.searchParams.get("tarjeta") === "1") {
    const venta = await prisma.kpi.findFirst({
      where: { storeId, userId, dailySales: { gt: 0 }, date: { gte: este.desde, lte: hoy } }, select: { id: true }
    });
    return NextResponse.json({ abierto: true, anio: venta ? anio : null }, { headers });
  }

  const [propias, equipo, asistencia, comision] = await Promise.all([
    prisma.kpi.findMany({ where: { storeId, userId, date: { gte: anterior.desde, lte: este.hasta } }, include }),
    session.role === "ASESOR"
      ? prisma.kpi.findMany({ where: { storeId, user: ADVISOR_WHERE, date: { gte: este.desde, lte: este.hasta } }, include })
      : [],
    prisma.attendance.findMany({
      where: { storeId, userId, date: { gte: este.desde, lte: este.hasta } },
      select: { date: true, status: true, minutesLate: true }
    }),
    // Si falla, se pierde una pantalla y no el Wrapped entero.
    !comisionesVisibles(session) ? null : comisionesDelAnio(session, anio, hoy).catch((error: unknown) => {
      console.error("[wrapped] comisiones", error);
      return null;
    })
  ]);

  const wrapped = construirWrapped({ anio, hoy, userId, nombre: firstName(session.name), propias, equipo, asistencia, comision });
  return NextResponse.json({ abierto: true, wrapped }, { headers });
}
