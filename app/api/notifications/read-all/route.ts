import { NextResponse } from "next/server";
import { isApiError } from "@/lib/api";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { prisma } from "@/lib/prisma";
import { notificationScope } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const result = await prisma.notification.updateMany({
    where: { ...notificationScope(session), readAt: null },
    data: { readAt: new Date() }
  });
  return NextResponse.json({ updated: result.count });
}
