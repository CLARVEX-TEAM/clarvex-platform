import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceUploadRateLimit, isApiError, parseJson } from "@/lib/api";
import { entregaAjena, unaSolaVez } from "@/lib/entrega-diferida";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { isInventoryCategory, INVENTORY_CATEGORY_LABELS } from "@/lib/inventory";
import { validateEvidenceImage } from "@/lib/evidence";
import { createNotifications } from "@/lib/notifications";
import { dispatchPushToUsers } from "@/lib/push";
import { firstName } from "@/lib/daily-summary";
import { prisma } from "@/lib/prisma";
import { deleteFromR2, signR2Url, uploadToR2 } from "@/lib/r2";
import { inventoryCaption } from "@/lib/webhook-caption";
import { isPhotoWebhookEnabled, sendPhotoWebhook } from "@/lib/webhooks";
import { storeKey } from "@/lib/r2-keys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type ReportWithUsers = {
  id: string;
  productName: string;
  category: string;
  note: string | null;
  photoUrl: string | null;
  status: string;
  createdAt: Date;
  resolvedAt: Date | null;
  reporter: { name: string; photoUrl: string | null };
  resolvedBy: { name: string } | null;
};

// La foto del PRODUCTO vive en R2 y se sirve firmada (el bucket es privado).
// La foto del REPORTERO es una foto de perfil: se deja tal cual y el cliente la
// resuelve contra el proxy autenticado (lib/photo-src).
async function serialize(report: ReportWithUsers) {
  return {
    id: report.id,
    productName: report.productName,
    category: report.category,
    note: report.note,
    photoUrl: await signR2Url(report.photoUrl),
    status: report.status,
    createdAt: report.createdAt.toISOString(),
    resolvedAt: report.resolvedAt?.toISOString() ?? null,
    reporter: { name: report.reporter.name, photoUrl: report.reporter.photoUrl },
    resolvedBy: report.resolvedBy ? { name: report.resolvedBy.name } : null
  };
}

export async function GET(request: Request) {
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const reports = await prisma.inventoryReport.findMany({
    where: { storeId: session.storeId },
    include: { reporter: { select: { name: true, photoUrl: true } }, resolvedBy: { select: { name: true } } },
    // Abiertos primero, luego por fecha (recientes arriba).
    orderBy: [{ status: "asc" }, { createdAt: "desc" }]
  });
  return NextResponse.json({ reports: await Promise.all(reports.map(serialize)) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const limited = await enforceUploadRateLimit(session.userId);
  if (limited) return limited;

  let productName = "";
  let category = "";
  let note = "";
  let bytes: Uint8Array | null = null;
  let fileType = "";
  if ((request.headers.get("content-type") ?? "").includes("application/json")) {
    const parsed = await parseJson(request, z.object({
      productName: z.string().trim().min(2).max(120),
      category: z.string().trim().min(1),
      note: z.string().trim().max(500).optional(),
      photoBase64: z.string().max(8_000_000).optional(),
      photoType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional()
    }));
    if ("response" in parsed) return parsed.response;
    productName = parsed.data.productName;
    category = parsed.data.category;
    note = parsed.data.note ?? "";
    if (parsed.data.photoBase64 && parsed.data.photoType) {
      bytes = Buffer.from(parsed.data.photoBase64, "base64");
      fileType = parsed.data.photoType;
    }
  } else {
    const form = await request.formData().catch(() => null);
    const ajena = entregaAjena(form, session);
    if (ajena) return ajena;
    productName = form?.get("productName")?.toString().trim() ?? "";
    category = form?.get("category")?.toString().trim() ?? "";
    note = form?.get("note")?.toString().trim() ?? "";
    const rawFile = form?.get("photo");
    if (rawFile instanceof File && rawFile.size > 0) {
      bytes = new Uint8Array(await rawFile.arrayBuffer());
      fileType = rawFile.type;
    }
  }
  if (productName.length < 2 || productName.length > 120) return NextResponse.json({ error: "Indica el producto (2-120 caracteres)." }, { status: 400 });
  if (!isInventoryCategory(category)) return NextResponse.json({ error: "Categoría inválida." }, { status: 400 });
  if (note.length > 500) return NextResponse.json({ error: "La nota no puede superar 500 caracteres." }, { status: 400 });

  const foto = bytes;
  const cuerpo = { productName, category, note, foto: foto && createHash("sha256").update(foto).digest("hex") };
  return unaSolaVez(request, session, "/api/inventory", cuerpo, async () => {
    let photoUrl: string | null = null;
    if (foto) {
      const validation = validateEvidenceImage({ type: fileType, size: foto.byteLength }, foto);
      if (!validation.valid) return NextResponse.json({ error: validation.error }, { status: 400 });
      try {
        const key = storeKey(session.storeId, "inventory", `${session.userId}-${Date.now()}-${crypto.randomUUID()}.${validation.extension}`);
        photoUrl = await uploadToR2(key, foto, fileType);
      } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo subir la foto." }, { status: 500 });
      }
    }

    try {
      const report = await prisma.inventoryReport.create({
        data: { storeId: session.storeId, reporterId: session.userId, productName, category, note: note || null, photoUrl },
        include: { reporter: { select: { name: true, photoUrl: true } }, resolvedBy: { select: { name: true } } }
      });

      const managers = await prisma.user.findMany({ where: { storeId: session.storeId, role: { in: ["GERENTE", "SUBGERENTE"] }, id: { not: session.userId } }, select: { id: true } });
      const managerIds = managers.map((manager) => manager.id);
      if (managerIds.length > 0) {
        const title = "Reporte de inventario";
        const body = `${firstName(session.name)} reportó ${INVENTORY_CATEGORY_LABELS[category] ?? category}: ${productName}`;
        await createNotifications(prisma, managerIds.map((id) => ({ storeId: session.storeId, userId: id, type: "INVENTORY_REPORT" as const, title, body })));
        dispatchPushToUsers(managerIds, { title, body, tag: "inventario", url: "/faltantes" }).catch(() => undefined);
      }

      // Aviso a n8n → Telegram. Solo si hay foto: un faltante sin imagen no aporta
      // nada en un canal. Fire-and-forget, igual que las evidencias.
      if (photoUrl && isPhotoWebhookEnabled(session.storeId)) {
        void (async () => {
          const store = await prisma.store.findUnique({ where: { id: session.storeId }, select: { name: true } });
          const signed = await signR2Url(photoUrl, 6 * 60 * 60);
          await sendPhotoWebhook({
            type: "inventory",
            storeId: session.storeId,
            storeName: store?.name ?? "Tienda",
            caption: inventoryCaption({
              storeName: store?.name ?? "Tienda",
              reporterName: session.name,
              employeeNumber: session.employeeNumber,
              productName: report.productName,
              category: INVENTORY_CATEGORY_LABELS[report.category] ?? report.category,
              note: report.note,
              createdAt: report.createdAt
            }),
            imageUrl: signed ?? photoUrl,
            fileName: null,
            createdAt: report.createdAt.toISOString()
          });
        })().catch(() => undefined);
      }

      return NextResponse.json({ report: await serialize(report) }, { status: 201 });
    } catch (error) {
      if (photoUrl) await deleteFromR2(photoUrl).catch(() => undefined);
      return NextResponse.json({ error: "No se pudo guardar el reporte." }, { status: 500 });
    }
  });
}
