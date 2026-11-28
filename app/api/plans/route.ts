import { ADVISOR_WHERE } from "@/lib/store-people";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isApiError, parseJson } from "@/lib/api";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { prisma } from "@/lib/prisma";
import { createNotifications } from "@/lib/notifications";
import { dispatchPushToUsers } from "@/lib/push";

export const dynamic = "force-dynamic";

const planSchema = z.object({
  userId: z.string().min(1),
  date: z.string().date(),
  dailyGoal: z.number().nonnegative().max(100000000),
  focus: z.string().trim().min(3).max(500),
  message: z.string().trim().min(3).max(1000),
  activities: z.array(z.string().trim().min(3).max(300)).min(1).max(30)
});

export async function GET(request: Request) {
  const session = await requireSessionOrRetool(request, ["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) return session;
  const plans = await prisma.dayPlan.findMany({
    where: { storeId: session.storeId },
    include: { activities: true },
    orderBy: { date: "desc" }
  });
  return NextResponse.json({
    plans: plans.map((plan) => ({
      id: plan.id,
      userId: plan.userId,
      date: plan.date.toISOString().slice(0, 10),
      dailyGoal: Number(plan.dailyGoal),
      focus: plan.focus,
      message: plan.message,
      published: plan.publishedAt !== null,
      activities: plan.activities.map((activity) => ({ id: activity.id, title: activity.title, completed: activity.completed, autoKey: activity.autoKey }))
    }))
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request, ["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) return session;
  const parsed = await parseJson(request, planSchema);
  if ("response" in parsed) return parsed.response;
  const user = await prisma.user.findFirst({ where: { id: parsed.data.userId, storeId: session.storeId, ...ADVISOR_WHERE } });
  if (!user) return NextResponse.json({ error: "El asesor no pertenece a tu tienda." }, { status: 400 });
  const plan = await prisma.$transaction(async (tx) => {
    const created = await tx.dayPlan.create({
      data: { userId: user.id, storeId: session.storeId, date: new Date(`${parsed.data.date}T12:00:00.000Z`), dailyGoal: user.hasSalesTarget ? parsed.data.dailyGoal : 0, focus: parsed.data.focus, message: parsed.data.message, publishedAt: new Date(), activities: { create: parsed.data.activities.map((title) => ({ title })) } },
      include: { activities: true }
    });
    await createNotifications(tx, [{
      storeId: session.storeId,
      userId: user.id,
      type: "PLAN_READY",
      title: "Tu plan del dia esta listo",
      body: parsed.data.focus
    }]);
    return created;
  });
  dispatchPushToUsers([user.id], { title: "Tu plan del dia esta listo", body: parsed.data.focus, tag: "plan-listo", url: "/plan" }).catch(() => undefined);
  return NextResponse.json({ plan: { id: plan.id, userId: plan.userId, date: plan.date.toISOString().slice(0, 10), dailyGoal: Number(plan.dailyGoal), focus: plan.focus, message: plan.message, activities: plan.activities.map((activity) => ({ id: activity.id, title: activity.title, completed: activity.completed })) } }, { status: 201 });
}
