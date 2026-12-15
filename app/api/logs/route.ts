import { claveDeLaPeticion, conIdempotencia } from "@/lib/idempotencia-db";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isApiError, parseJson } from "@/lib/api";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { prisma } from "@/lib/prisma";
import { signR2Url } from "@/lib/r2";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireSessionOrRetool(request, ["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) return session;
  const entries = await prisma.storeLog.findMany({ where: { storeId: session.storeId }, orderBy: { createdAt: "asc" } });
  // La evidencia vive en R2 (bucket privado) → URL firmada, igual que en app-data.
  const signed = await Promise.all(entries.map((entry) => signR2Url(entry.evidenceUrl)));
  return NextResponse.json({ logEntries: entries.map((entry, index) => ({ id: entry.id, date: entry.createdAt.toISOString(), authorId: entry.authorId, category: entry.category, description: entry.description, evidenceUrl: signed[index] })) });
}

export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request, ["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) return session;
  const parsed = await parseJson(request, z.object({ category: z.string().trim().min(3).max(80), description: z.string().trim().min(3).max(2000) }));
  if ("response" in parsed) return parsed.response;
  const result = await conIdempotencia({
    clave: claveDeLaPeticion(request), storeId: session.storeId, userId: session.userId,
    route: "/api/logs", cuerpo: { route: "/api/logs", userId: session.userId, ...parsed.data }
  }, async () => {
    const entry = await prisma.storeLog.create({ data: { storeId: session.storeId, authorId: session.userId, ...parsed.data } });
    return { status: 201, body: { logEntry: { id: entry.id, date: entry.createdAt.toISOString(), authorId: entry.authorId, category: entry.category, description: entry.description, evidenceUrl: entry.evidenceUrl } } };
  });
  return NextResponse.json(result.body, { status: result.status });
}
