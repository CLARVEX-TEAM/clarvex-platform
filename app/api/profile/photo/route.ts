import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceUploadRateLimit, isApiError, parseJson } from "@/lib/api";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { prisma } from "@/lib/prisma";
import { validateProfilePhoto } from "@/lib/profile-photo";
import { deleteFromR2, signR2Url, uploadToR2 } from "@/lib/r2";
import { storeKey } from "@/lib/r2-keys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const limited = await enforceUploadRateLimit(session.userId);
  if (limited) return limited;

  let bytes: Uint8Array;
  let fileType: string;
  if ((request.headers.get("content-type") ?? "").includes("application/json")) {
    const parsed = await parseJson(request, z.object({ photoBase64: z.string().max(8_000_000), photoType: z.enum(["image/jpeg", "image/png", "image/webp"]) }));
    if ("response" in parsed) return parsed.response;
    bytes = Buffer.from(parsed.data.photoBase64, "base64");
    fileType = parsed.data.photoType;
  } else {
    const form = await request.formData().catch(() => null);
    const file = form?.get("photo");
    if (!(file instanceof File)) return NextResponse.json({ error: "Selecciona una imagen." }, { status: 400 });
    bytes = new Uint8Array(await file.arrayBuffer());
    fileType = file.type;
  }

  const validation = validateProfilePhoto({ type: fileType, size: bytes.byteLength }, bytes);
  if (!validation.valid) return NextResponse.json({ error: validation.error }, { status: 400 });

  const key = storeKey(session.storeId, "profiles", `${session.userId}-${Date.now()}.${validation.extension}`);
  let photoUrl: string;
  try {
    photoUrl = await uploadToR2(key, bytes, fileType);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo subir la foto." }, { status: 500 });
  }

  const previous = await prisma.user.findFirst({ where: { id: session.userId }, select: { photoUrl: true } });
  if (!previous) {
    await deleteFromR2(photoUrl);
    return NextResponse.json({ error: "Usuario no encontrado." }, { status: 404 });
  }

  await prisma.user.update({ where: { id: session.userId }, data: { photoUrl } });

  if (previous.photoUrl) {
    deleteFromR2(previous.photoUrl).catch(() => undefined);
  }

  return NextResponse.json({ photoUrl: await signR2Url(photoUrl) });
}
