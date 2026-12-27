import { createHash } from "node:crypto";
import { claveDeLaPeticion, conIdempotencia } from "@/lib/idempotencia-db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { enforceUploadRateLimit, isApiError, parseJson } from "@/lib/api";
import { entregaAjena } from "@/lib/entrega-diferida";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { serializeEvidence } from "@/lib/discussion";
import { authorizeResource, parseResourceTarget, targetWhere, validateEvidenceImage } from "@/lib/evidence";
import { createNotifications } from "@/lib/notifications";
import { dispatchPushToUsers } from "@/lib/push";
import { prisma } from "@/lib/prisma";
import { deleteFromR2, signR2Url, uploadToR2 } from "@/lib/r2";
import { evidenceCaption } from "@/lib/webhook-caption";
import { isPhotoWebhookEnabled, sendPhotoWebhook } from "@/lib/webhooks";
import { storeKey } from "@/lib/r2-keys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_FILES = 5;

export async function GET(request: NextRequest) {
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const target = parseResourceTarget({
    pendingId: request.nextUrl.searchParams.get("pendingId") ?? undefined,
    taskId: request.nextUrl.searchParams.get("taskId") ?? undefined,
    logEntryId: request.nextUrl.searchParams.get("logEntryId") ?? undefined
  });
  if (!target) return NextResponse.json({ error: "Indica exactamente un recurso." }, { status: 400 });
  if (!await authorizeResource(prisma, session, target)) return NextResponse.json({ error: "Recurso no encontrado o sin permiso." }, { status: 404 });
  const evidences = await prisma.evidence.findMany({
    where: { storeId: session.storeId, ...targetWhere(target) },
    include: { uploadedBy: { select: { name: true, photoUrl: true } } },
    orderBy: { createdAt: "desc" }
  });
  return NextResponse.json({ evidences: evidences.map(serializeEvidence) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const limited = await enforceUploadRateLimit(session.userId);
  if (limited) return limited;
  type Candidate = { name: string; type: string; bytes: Uint8Array; extension: string };
  const validated: Candidate[] = [];
  let target: ReturnType<typeof parseResourceTarget>;
  let note = "";
  if ((request.headers.get("content-type") ?? "").includes("application/json")) {
    const parsed = await parseJson(request, z.object({
      logEntryId: z.string().min(1),
      note: z.string().trim().max(500).optional(),
      fileBase64: z.string().max(8_000_000),
      fileType: z.enum(["image/jpeg", "image/png", "image/webp"]),
      fileName: z.string().trim().min(1).max(255)
    }));
    if ("response" in parsed) return parsed.response;
    target = parseResourceTarget({ logEntryId: parsed.data.logEntryId });
    note = parsed.data.note ?? "";
    const bytes = Buffer.from(parsed.data.fileBase64, "base64");
    const validation = validateEvidenceImage({ type: parsed.data.fileType, size: bytes.byteLength }, bytes);
    if (!validation.valid) return NextResponse.json({ error: validation.error }, { status: 400 });
    validated.push({ name: parsed.data.fileName, type: parsed.data.fileType, bytes, extension: validation.extension });
  } else {
    const form = await request.formData().catch(() => null);
    const ajena = entregaAjena(form, session);
    if (ajena) return ajena;
    const files = (form?.getAll("files") ?? []).filter((file): file is File => file instanceof File);
    if (files.length === 0) return NextResponse.json({ error: "Selecciona al menos una imagen." }, { status: 400 });
    if (files.length > MAX_FILES) return NextResponse.json({ error: `Máximo ${MAX_FILES} fotos por evidencia.` }, { status: 400 });
    target = parseResourceTarget({
      pendingId: form?.get("pendingId")?.toString(),
      taskId: form?.get("taskId")?.toString(),
      logEntryId: form?.get("logEntryId")?.toString()
    });
    note = form?.get("note")?.toString().trim() ?? "";
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const validation = validateEvidenceImage(file, bytes);
      if (!validation.valid) return NextResponse.json({ error: `${file.name}: ${validation.error}` }, { status: 400 });
      validated.push({ name: file.name, type: file.type, bytes, extension: validation.extension });
    }
  }
  if (!target) return NextResponse.json({ error: "Indica exactamente un recurso." }, { status: 400 });
  const resource = await authorizeResource(prisma, session, target);
  if (!resource) return NextResponse.json({ error: "Recurso no encontrado o sin permiso." }, { status: 404 });
  if (note.length > 500) return NextResponse.json({ error: "La nota no puede superar 500 caracteres." }, { status: 400 });

  const clave = claveDeLaPeticion(request);
  const cuerpo = clave ? {
    route: "/api/evidences/upload", userId: session.userId, target, note,
    files: validated.map(({ name, type, bytes }) => ({ name, type, hash: createHash("sha256").update(bytes).digest("hex") }))
  } : null;
  try {
    const response = await conIdempotencia({
      clave, userId: session.userId, storeId: session.storeId, route: "/api/evidences/upload", cuerpo
    }, async () => {
      let committed = false;
      const uploaded: Array<{ url: string; file: { name: string; type: string } }> = [];
      try {
        for (const { name, type, bytes, extension } of validated) {
          const key = storeKey(session.storeId, "evidences", `${session.userId}-${Date.now()}-${crypto.randomUUID()}.${extension}`);
          const url = await uploadToR2(key, bytes, type);
          uploaded.push({ url, file: { name, type } });
        }

        // Una vez confirmada la transacción no se borra la foto por un fallo al firmar.
        const signedUrls = await Promise.all(uploaded.map(evidence => signR2Url(evidence.url)));
        const result = await prisma.$transaction(async (tx) => {
          const created = await Promise.all(
            uploaded.map(({ url, file }) =>
              tx.evidence.create({
                data: {
                  storeId: session.storeId,
                  uploadedById: session.userId,
                  ...targetWhere(target),
                  url,
                  fileName: file.name.slice(0, 255),
                  mimeType: file.type,
                  note: note || null
                },
                include: { uploadedBy: { select: { name: true, photoUrl: true } } }
              })
            )
          );
          const recipients = new Set<string>();
          if (resource.recipientId !== session.userId) recipients.add(resource.recipientId);
          if (resource.kind === "task" || resource.kind === "pending") {
            const managers = await tx.user.findMany({ where: { storeId: session.storeId, role: { in: ["GERENTE", "SUBGERENTE"] }, id: { not: session.userId } }, select: { id: true } });
            managers.forEach((m) => recipients.add(m.id));
          }
          const recipientList = Array.from(recipients);
          await createNotifications(tx, recipientList.map((userId) => ({
            storeId: session.storeId,
            userId,
            type: "EVIDENCE_ADDED" as const,
            title: "Nueva evidencia",
            body: resource.title
          })));
          return { created, recipientList };
        });

        committed = true;
        const evidenceUrl = resource.kind === "announcement" ? "/comunicados" : resource.kind === "task" ? "/plan" : resource.kind === "logEntry" ? "/bitacora" : "/pendientes";
        dispatchPushToUsers(result.recipientList, { title: "📎 Nueva evidencia", body: `${session.name} subió evidencia en "${resource.title}"`, tag: "evidencia", url: evidenceUrl }).catch(() => undefined);


        // Aviso a n8n → canal de Telegram. Fire-and-forget: si n8n está caído, la
        // evidencia YA quedó guardada. No se rompe una subida por una notificación.
        if (isPhotoWebhookEnabled(session.storeId)) {
          void (async () => {
            const store = await prisma.store.findUnique({ where: { id: session.storeId }, select: { name: true } });
            // 6 h: le da margen a n8n para reintentar si estaba caído al momento.
            const urls = await Promise.all(result.created.map((evidence) => signR2Url(evidence.url, 6 * 60 * 60)));
            await Promise.all(result.created.map((evidence, index) => sendPhotoWebhook({
              type: "evidence",
              storeId: session.storeId,
              storeName: store?.name ?? "Tienda",
              caption: evidenceCaption({
                storeName: store?.name ?? "Tienda",
                uploaderName: session.name,
                employeeNumber: session.employeeNumber,
                resourceKind: resource.kind,
                resourceTitle: resource.title,
                note: evidence.note,
                createdAt: evidence.createdAt
              }),
              imageUrl: urls[index] ?? evidence.url,
              fileName: evidence.fileName,
              createdAt: evidence.createdAt.toISOString()
            })));
          })().catch(() => undefined);
        }

        return { status: 201, body: {
          evidences: result.created.map((evidence, index) => ({ ...serializeEvidence(evidence), url: signedUrls[index] ?? evidence.url }))
        } };
      } catch (error) {
        if (!committed) await Promise.allSettled(uploaded.map(({ url }) => deleteFromR2(url)));
        throw error;
      }
    });
    return NextResponse.json(response.body, { status: response.status });
  } catch {
    return NextResponse.json({ error: "No se pudo guardar la evidencia." }, { status: 500 });
  }
}
