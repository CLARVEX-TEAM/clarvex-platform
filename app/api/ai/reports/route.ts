import { NextResponse } from "next/server";
import { denyDemo, enforceAiRateLimit, requireSession, isApiError } from "@/lib/api";
import { requireAdminCapture } from "@/lib/admin-capture-auth";
import { toUserFacingCopilotError } from "@/lib/ai/errors";
import { ClarvexIntelligence } from "@/lib/clarvex-intelligence";
import { retoolManagerSession } from "@/lib/retool-session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  let session = await requireSession(["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) {
    const unauthorized = requireAdminCapture(request);
    if (unauthorized) return unauthorized;
    const params = new URL(request.url).searchParams;
    const storeId = params.get("storeId");
    if (!storeId) return NextResponse.json({ error: "Tienda inválida." }, { status: 400 });
    session = retoolManagerSession(storeId, params.get("actor") ?? undefined);
  }
  const demo = denyDemo(session);
  if (demo) return demo;
  const limited = await enforceAiRateLimit(session.userId);
  if (limited) return limited;

  const params = new URL(request.url).searchParams;
  const type = (params.get("type") || "WEEKLY") as "DAILY" | "WEEKLY" | "MONTHLY";
  const startStr = params.get("start");
  const endStr = params.get("end");

  if (!startStr || !endStr) {
    return NextResponse.json(
      { error: "Parámetros start y end requeridos (formato YYYY-MM-DD)." },
      { status: 400 }
    );
  }

  try {
    const report = await ClarvexIntelligence.generateIaReport(session, type, startStr, endStr);
    return NextResponse.json(report);
  } catch (error: unknown) {
    console.error("[IA Report Route Error]:", error);
    const facing = toUserFacingCopilotError(error);
    const message = error instanceof Error && /json|reporte incompleto/i.test(error.message)
      ? "No pudimos generar el reporte IA en este momento. Intenta de nuevo en unos segundos."
      : facing.message;
    return NextResponse.json({ error: message }, { status: facing.status });
  }
}
