import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminCapture } from "@/lib/admin-capture-auth";
import { captureKpis } from "@/lib/kpi-capture";
import { resolveMonterreyDate } from "@/lib/cron-time";
import { avisarVentaEnVivo } from "@/lib/venta-en-vivo";
import { ConflictoPos, corteInput } from "@/lib/pos-corte";
import { origenDeLaVenta } from "@/lib/origen-venta-consulta";
import { historialDeCortes } from "@/lib/historial-cortes";
import { guardarCortePos } from "@/lib/guardar-corte-pos";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Recalcular ranking y acumulados recorre varias filas por cada día tocado.
export const maxDuration = 120;

/**
 * Captura manual de KPIs desde el panel externo (Retool), sin sesión.
 *
 * Solo acepta los datos CRUDOS: meta, venta, tickets y piezas. `upt`,
 * `avgTicket`, `ranking` y los acumulados del mes los deriva el servidor — ver
 * `lib/kpi-capture`. No se aceptan derivados desde el cliente a propósito: si
 * llegaran, podrían contradecir a sus propios sumandos sin que nadie lo note.
 */
const bodySchema = z.object({
  storeId: z.string().min(1).max(64),
  corte: corteInput.optional(),
  entries: z
    .array(
      z.object({
        employeeNumber: z.string().min(1).max(32),
        date: z.string().min(10).max(10),
        dailyGoal: z.union([z.number(), z.string()]).nullish(),
        dailySales: z.union([z.number(), z.string()]).nullish(),
        transactions: z.union([z.number(), z.string()]).nullish(),
        pieces: z.union([z.number(), z.string()]).nullish(),
        // Margen del día, del reporte del POS. Van juntos o no van.
        grossSales: z.union([z.number(), z.string()]).nullish(),
        discountAmount: z.union([z.number(), z.string()]).nullish()
      })
    )
    .max(400),
  // Tráfico de TIENDA por fecha. Va aparte de `entries` porque no es un dato de
  // persona: se escribe igual en la fila de cada asesor de ese día.
  traffic: z
    .array(
      z.object({
        date: z.string().min(10).max(10),
        value: z.union([z.number(), z.string()]).nullish()
      })
    )
    .max(40)
    .optional()
});

export async function GET(request: Request) {
  const unauthorized = requireAdminCapture(request);
  if (unauthorized) return unauthorized;
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = z.object({ storeId: z.string().min(1).max(64), date: z.iso.date() }).safeParse(params);
  if (!parsed.success) return NextResponse.json({ error: "Fecha o tienda inválidas." }, { status: 400 });
  const [cortes, origenVenta] = await Promise.all([
    historialDeCortes(parsed.data.storeId, new Date(parsed.data.date)),
    origenDeLaVenta(parsed.data.storeId, parsed.data.date)
  ]);
  return NextResponse.json({ date: parsed.data.date, cortes, origenVenta }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const unauthorized = requireAdminCapture(request);
  if (unauthorized) return unauthorized;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Cuerpo invalido." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Cuerpo invalido.", detail: parsed.error.issues.map((issue) => issue.message) },
      { status: 400 }
    );
  }

  const store = await prisma.store.findUnique({ where: { id: parsed.data.storeId }, select: { id: true } });
  if (!store) return NextResponse.json({ error: "Tienda no encontrada." }, { status: 404 });

  const { corte, entries, storeId, traffic = [] } = parsed.data;
  if (!entries.length && !corte && !traffic.length) return NextResponse.json({ error: "Sin datos que guardar." }, { status: 400 });
  let outcome;
  try {
    outcome = corte ? await guardarCortePos(storeId, corte, entries, traffic) : await captureKpis(storeId, entries, traffic);
  } catch (error) {
    if (error instanceof ConflictoPos) return NextResponse.json({ error: error.message }, { status: 409 });
    if (corte && error && typeof error === "object" && "code" in error && ["P2034", "P2002"].includes(String(error.code)))
      return NextResponse.json({ error: "Otra captura cambió el día. Vuelve a cargarlo." }, { status: 409 });
    throw error;
  }
  if (!outcome.ok) {
    return NextResponse.json({ error: "Hay filas invalidas.", detail: outcome.errors }, { status: 422 });
  }

  // La venta en vivo: si se capturó venta de HOY, a cada quien se le actualiza
  // su notificación silenciosa. Sin esperar: la captura ya quedó y una
  // notificación no puede hacerla esperar ni fallar.
  const hoy = resolveMonterreyDate();
  if (outcome.capturedDates.has(hoy.dateKey)) {
    void avisarVentaEnVivo(parsed.data.storeId, hoy.utcDate);
  }

  return NextResponse.json({ ok: true, ...outcome.result });
}
