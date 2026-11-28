import { NextResponse } from "next/server";
import { enforceAiRateLimit, isApiError } from "@/lib/api";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { ClarvexIntelligence } from "@/lib/clarvex-intelligence";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request, ["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) return session;
  const limited = await enforceAiRateLimit(session.userId);
  if (limited) return limited;

  try {
    const { prompt } = await request.json();
    if (!prompt || typeof prompt !== "string") {
      return NextResponse.json({ error: "Debe ingresar una idea o descripción para el comunicado." }, { status: 400 });
    }

    const announcement = await ClarvexIntelligence.generateAnnouncement(session, prompt);
    return NextResponse.json(announcement);
  } catch (error: any) {
    console.error("[Announcements Gen Route Error]:", error);
    return NextResponse.json(
      { error: error.message || "Error al generar el comunicado con IA." },
      { status: 500 }
    );
  }
}
