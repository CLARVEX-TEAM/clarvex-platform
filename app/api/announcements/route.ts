import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceUploadRateLimit, isApiError, parseJson } from "@/lib/api";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { createAnnouncement } from "@/lib/services/announcement-service";
import { validateProfilePhoto } from "@/lib/profile-photo";
import { prisma } from "@/lib/prisma";
import { deleteFromR2, signR2Url, uploadToR2 } from "@/lib/r2";
import { storeKey } from "@/lib/r2-keys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const textSchema = z.object({ title: z.string().trim().min(3).max(120), body: z.string().trim().min(3).max(2000) });
const jsonSchema = textSchema.extend({
  imageBase64: z.string().max(8_000_000).optional(),
  imageType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional()
});

export async function GET(request: Request) {
  const session = await requireSessionOrRetool(request, ["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) return session;
  const announcements = await prisma.announcement.findMany({
    where: { storeId: session.storeId },
    include: { reads: true, reactions: true, author: { select: { name: true, photoUrl: true } } },
    orderBy: { createdAt: "desc" }
  });
  return NextResponse.json({
    viewerId: session.userId,
    announcements: await Promise.all(announcements.map(async (announcement) => ({
      id: announcement.id,
      title: announcement.title,
      body: announcement.body,
      imageUrl: await signR2Url(announcement.imageUrl),
      authorId: announcement.authorId,
      authorName: announcement.author.name,
      authorPhotoUrl: await signR2Url(announcement.author.photoUrl),
      date: announcement.createdAt.toISOString(),
      readBy: announcement.reads.map((read) => read.userId),
      reactions: announcement.reactions.map((reaction) => ({ emoji: reaction.emoji, userId: reaction.userId }))
    })))
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request, ["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) return session;
  const limited = await enforceUploadRateLimit(session.userId);
  if (limited) return limited;

  const contentType = request.headers.get("content-type") ?? "";
  let title: string;
  let body: string;
  let imageUrl: string | null = null;

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: "Formulario invalido." }, { status: 400 });

    const parsed = textSchema.safeParse({ title: form.get("title"), body: form.get("body") });
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos invalidos." }, { status: 400 });
    title = parsed.data.title;
    body = parsed.data.body;

    const imageFile = form.get("image");
    if (imageFile instanceof File && imageFile.size > 0) {
      const bytes = new Uint8Array(await imageFile.arrayBuffer());
      const validation = validateProfilePhoto(imageFile, bytes);
      if (!validation.valid) return NextResponse.json({ error: validation.error }, { status: 400 });
      const key = storeKey(session.storeId, "announcements", `${session.userId}-${Date.now()}.${validation.extension}`);
      try {
        imageUrl = await uploadToR2(key, bytes, imageFile.type);
      } catch {
        return NextResponse.json({ error: "No se pudo subir la imagen." }, { status: 500 });
      }
    }
  } else {
    const parsed = await parseJson(request, jsonSchema);
    if ("response" in parsed) return parsed.response;
    title = parsed.data.title;
    body = parsed.data.body;
    if (parsed.data.imageBase64 && parsed.data.imageType) {
      const bytes = Buffer.from(parsed.data.imageBase64, "base64");
      const validation = validateProfilePhoto({ type: parsed.data.imageType, size: bytes.byteLength }, bytes);
      if (!validation.valid) return NextResponse.json({ error: validation.error }, { status: 400 });
      const key = storeKey(session.storeId, "announcements", `${session.userId}-${Date.now()}.${validation.extension}`);
      try {
        imageUrl = await uploadToR2(key, bytes, parsed.data.imageType);
      } catch {
        return NextResponse.json({ error: "No se pudo subir la imagen." }, { status: 500 });
      }
    }
  }

  const announcement = await createAnnouncement(session, { title, body, imageUrl }).catch(async (error) => {
    if (imageUrl) deleteFromR2(imageUrl).catch(() => undefined);
    throw error;
  });

  // Firmada para que la UI pinte la imagen recién subida sin esperar al refetch
  // (el bucket es privado: la URL pública que devuelve uploadToR2 no sirve sola).
  return NextResponse.json(
    { announcement: { ...announcement, imageUrl: await signR2Url(announcement.imageUrl) } },
    { status: 201 }
  );
}
