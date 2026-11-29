import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminCapture } from "@/lib/admin-capture-auth";
import type { AttendanceStatus } from "@/lib/attendance";
import { hoursBalances } from "@/lib/hours-account";
import { prisma } from "@/lib/prisma";
import { signR2Url } from "@/lib/r2";
import { attendanceMonthRanges, buildAttendanceMonth } from "@/lib/retool-attendance-month";
import { PERSON_WHERE } from "@/lib/store-people";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const querySchema = z.object({
  storeId: z.string().min(1).max(64),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
});

/**
 * GET /api/admin/retool/attendance-month?storeId=…&month=YYYY-MM
 *
 * La asistencia del mes para la pantalla de Retool, con el MISMO cálculo que
 * `/escritorio/asistencia`. Solo lectura. La tienda la decide el backend de
 * Retool con la identidad del usuario, nunca el navegador.
 */
export async function GET(request: Request) {
  const unauthorized = requireAdminCapture(request);
  if (unauthorized) return unauthorized;

  const params = new URL(request.url).searchParams;
  const parsed = querySchema.safeParse({ storeId: params.get("storeId") ?? "", month: params.get("month") ?? "" });
  if (!parsed.success) return NextResponse.json({ error: "Indica la tienda y el mes en formato AAAA-MM." }, { status: 400 });
  const { storeId, month } = parsed.data;

  const { natural, retail } = attendanceMonthRanges(month);
  // Se lee la unión de los dos meses: el retail puede empezar antes y acabar después.
  const start = new Date(`${natural.start < retail.start ? natural.start : retail.start}T00:00:00.000Z`);
  const end = new Date(`${natural.end > retail.end ? natural.end : retail.end}T00:00:00.000Z`);

  const [users, records, schedules] = await Promise.all([
    prisma.user.findMany({
      where: { storeId, ...PERSON_WHERE },
      select: { id: true, name: true, employeeNumber: true, role: true, photoUrl: true },
      orderBy: [{ role: "asc" }, { name: "asc" }]
    }),
    prisma.attendance.findMany({
      where: { storeId, date: { gte: start, lte: end } },
      orderBy: { date: "asc" }
    }),
    prisma.schedule.findMany({
      where: { storeId, date: { gte: start, lte: end } },
      select: { userId: true, date: true, status: true },
      orderBy: { date: "asc" }
    })
  ]);

  const ids = users.map((user) => user.id);
  const [balances, photos] = await Promise.all([
    hoursBalances(ids),
    Promise.all(users.map((user) => signR2Url(user.photoUrl)))
  ]);

  const data = buildAttendanceMonth({
    month,
    people: users.map((user, index) => {
      const hours = balances.get(user.id);
      return {
        id: user.id,
        name: user.name,
        employeeNumber: user.employeeNumber,
        role: user.role,
        photoUrl: photos[index] ?? null,
        balanceMinutes: hours?.balance ?? 0,
        balanceAdjustment: hours?.adjustment ?? 0,
        balanceEarned: hours?.earned ?? 0,
        balanceSpent: hours?.spent ?? 0,
        balanceSince: hours?.baselineAt ? hours.baselineAt.toISOString().slice(0, 10) : null
      };
    }),
    records: records.map((record) => ({
      id: record.id,
      userId: record.userId,
      date: record.date.toISOString().slice(0, 10),
      expectedAt: record.expectedAt,
      expectedLeaveAt: record.expectedLeaveAt,
      arrivedAt: record.arrivedAt,
      leftAt: record.leftAt,
      minutesLate: record.minutesLate,
      minutesBalance: record.minutesBalance,
      status: record.status as AttendanceStatus,
      entryText: record.entryText,
      source: record.source,
      note: record.note
    })),
    schedules: schedules.map((day) => ({
      userId: day.userId,
      date: day.date.toISOString().slice(0, 10),
      status: day.status
    }))
  });

  return NextResponse.json({ ok: true, ...data }, { headers: { "Cache-Control": "private, no-store" } });
}
