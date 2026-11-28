import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminCapture } from "@/lib/admin-capture-auth";
import { dashboardDateKey } from "@/lib/dashboard-kpi";
import { hoursBalances } from "@/lib/hours-account";
import { laborProfileDataWithCurrent } from "@/lib/labor-profile";
import { paidDaysBalances } from "@/lib/paid-days-account";
import { prisma } from "@/lib/prisma";
import { teamAchievement, teamWeekStart } from "@/lib/retool-team";
import { signR2Url } from "@/lib/r2";
import { vacationBalances } from "@/lib/vacation-account";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const querySchema = z.object({ storeId: z.string().min(1).max(64) });
const updateSchema = z.object({
  storeId: z.string().min(1).max(64),
  userId: z.string().min(1).max(64),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  hireDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  hoursOwed: z.number().min(-1000).max(1000).optional(),
  vacationDays: z.number().min(-1000).max(1000).optional(),
  paidDays: z.number().min(-1000).max(1000).optional()
});

function dateKey(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

export async function GET(request: Request) {
  const unauthorized = requireAdminCapture(request);
  if (unauthorized) return unauthorized;
  const parsed = querySchema.safeParse({ storeId: new URL(request.url).searchParams.get("storeId") ?? "" });
  if (!parsed.success) return NextResponse.json({ error: "Tienda inválida." }, { status: 400 });
  const storeId = parsed.data.storeId;
  const today = dashboardDateKey();
  const weekStart = teamWeekStart(today);
  const weekEnd = new Date(weekStart.getTime() + 6 * 86_400_000);

  const [users, schedules, kpis] = await Promise.all([
    prisma.user.findMany({
      where: { storeId, active: true, checklistOnly: false },
      select: {
        id: true, name: true, employeeNumber: true, role: true, photoUrl: true,
        birthDate: true, hireDate: true, hoursOwed: true, vacationDays: true, paidDays: true
      },
      orderBy: [{ role: "asc" }, { name: "asc" }]
    }),
    prisma.schedule.findMany({
      where: { storeId, date: { gte: weekStart, lte: weekEnd }, user: { active: true, checklistOnly: false } },
      select: { id: true, userId: true, date: true, status: true, statusRaw: true, startTime: true, endTime: true, zone: true },
      orderBy: [{ userId: "asc" }, { date: "asc" }]
    }),
    prisma.kpi.findMany({
      where: { storeId, date: new Date(`${today}T00:00:00.000Z`), user: { active: true, checklistOnly: false } },
      select: { userId: true, dailySales: true, dailyGoal: true }
    })
  ]);

  const userIds = users.map((user) => user.id);
  const [vacation, paid, hours, photos] = await Promise.all([
    vacationBalances(userIds),
    paidDaysBalances(userIds),
    hoursBalances(userIds),
    Promise.all(users.map((user) => signR2Url(user.photoUrl)))
  ]);
  const kpiByUser = new Map(kpis.map((kpi) => [kpi.userId, kpi]));

  return NextResponse.json({
    ok: true,
    generatedAt: new Date().toISOString(),
    date: today,
    weekStart: weekStart.toISOString().slice(0, 10),
    summary: {
      members: users.length,
      workingToday: schedules.filter((row) => row.date.toISOString().slice(0, 10) === today && (row.status === "WORKING" || row.status === "INVENTORY")).length,
      onGoal: users.filter((user) => {
        const kpi = kpiByUser.get(user.id);
        const achievement = teamAchievement(kpi ? Number(kpi.dailySales) : null, kpi ? Number(kpi.dailyGoal) : null);
        return achievement !== null && achievement >= 100;
      }).length
    },
    users: users.map((user, index) => {
      const days = vacation.get(user.id);
      const paidBalance = paid.get(user.id);
      const hoursBalance = hours.get(user.id);
      const kpi = kpiByUser.get(user.id);
      return {
        id: user.id,
        name: user.name,
        employeeNumber: user.employeeNumber,
        role: user.role,
        photoUrl: photos[index] ?? null,
        birthDate: dateKey(user.birthDate),
        hireDate: dateKey(user.hireDate),
        hoursOwed: user.hoursOwed,
        vacationDays: days?.available ?? user.vacationDays,
        vacationBaseline: days?.baseline ?? user.vacationDays,
        vacationEarned: days?.earned ?? 0,
        vacationTaken: days?.taken ?? 0,
        vacationPlanned: days?.planned ?? 0,
        paidDays: user.paidDays,
        paidAvailable: paidBalance?.available ?? user.paidDays,
        paidBaseline: paidBalance?.baseline ?? user.paidDays,
        paidEarned: paidBalance?.earned ?? 0,
        paidTaken: paidBalance?.taken ?? 0,
        paidPlanned: paidBalance?.planned ?? 0,
        hoursBalanceMinutes: hoursBalance?.balance ?? Math.round(user.hoursOwed * 60),
        hoursAdjustmentMinutes: hoursBalance?.adjustment ?? Math.round(user.hoursOwed * 60),
        hoursEarnedMinutes: hoursBalance?.earned ?? 0,
        hoursSpentMinutes: hoursBalance?.spent ?? 0,
        achievement: teamAchievement(kpi ? Number(kpi.dailySales) : null, kpi ? Number(kpi.dailyGoal) : null)
      };
    }),
    schedules: schedules.map((shift) => ({
      id: shift.id,
      userId: shift.userId,
      date: shift.date.toISOString().slice(0, 10),
      status: shift.status,
      statusRaw: shift.statusRaw,
      startTime: shift.startTime,
      endTime: shift.endTime,
      zone: shift.zone
    }))
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: Request) {
  const unauthorized = requireAdminCapture(request);
  if (unauthorized) return unauthorized;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Datos laborales inválidos." }, { status: 400 });
  const { storeId, userId, ...input } = parsed.data;
  const target = await prisma.user.findFirst({ where: { id: userId, storeId }, select: { id: true } });
  if (!target) return NextResponse.json({ error: "Integrante no encontrado." }, { status: 404 });

  const user = await prisma.user.update({
    where: { id: target.id },
    data: await laborProfileDataWithCurrent(target.id, input),
    select: { birthDate: true, hireDate: true, hoursOwed: true, vacationDays: true, paidDays: true }
  });
  return NextResponse.json({
    ok: true,
    user: {
      birthDate: dateKey(user.birthDate),
      hireDate: dateKey(user.hireDate),
      hoursOwed: user.hoursOwed,
      vacationDays: user.vacationDays,
      paidDays: user.paidDays
    }
  }, { headers: { "Cache-Control": "private, no-store" } });
}
