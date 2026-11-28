import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { requireAdminCapture } from "@/lib/admin-capture-auth";
import { tagQrPayload } from "@/lib/cycle-count";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const unauthorized = requireAdminCapture(request);
  if (unauthorized) return unauthorized;
  const storeId = new URL(request.url).searchParams.get("storeId");
  if (!storeId) return NextResponse.json({ error: "Tienda inválida." }, { status: 400 });
  const tags = await prisma.cycleCountTag.findMany({
    where: { storeId, active: true },
    select: { id: true, number: true, zone: true },
    orderBy: [{ zone: "asc" }, { number: "asc" }]
  });
  return NextResponse.json({
    ok: true,
    tags: await Promise.all(tags.map(async (tag) => ({
      ...tag,
      svg: await QRCode.toString(tagQrPayload(tag.number), { type: "svg", margin: 0, errorCorrectionLevel: "M" })
    })))
  }, { headers: { "Cache-Control": "private, no-store" } });
}
