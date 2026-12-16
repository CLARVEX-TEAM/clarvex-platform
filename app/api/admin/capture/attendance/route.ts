import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminCapture } from "@/lib/admin-capture-auth";
import { captureAttendance } from "@/lib/attendance-capture";
import { prisma } from "@/lib/prisma";
import { RETARDO_LIMIT } from "@/lib/quincena";
import { puedeRegresarse, retardosAntesDe } from "@/lib/retardos-del-mes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Captura manual de asistencia desde el panel externo (Retool), sin sesión.
 *
 * Sustituye a la hoja APERTURA. Se guarda con `source: "MANUAL"`, que el
 * importador del archivo respeta y no pisa.
 */
const bodySchema = z.object({
  storeId: z.string().min(1).max(64),
  entries: z
    .array(
      z.object({
        employeeNumber: z.string().min(1).max(32),
        date: z.string().min(10).max(10),
        arrivedAt: z.string().max(5).nullish(),
        lunchStart: z.string().max(5).nullish(),
        leftAt: z.string().max(5).nullish(),
        entryText: z.string().max(40).nullish(),
        note: z.string().max(300).nullish(),
        latePermission: z.boolean().nullish(),
        sentHome: z.boolean().nullish()
      })
    )
    .min(1, "No se recibió ninguna fila.")
    .max(200)
});

/**
 * A quién se le puede poner falta por 3 retardos ese día: `yaJunto` si ya los
 * tenía de antes, `siLlegaTarde` si con un retardo ese día los completa.
 */
export async function GET(request: Request) {
  const unauthorized = requireAdminCapture(request);
  if (unauthorized) return unauthorized;

  const params = new URL(request.url).searchParams;
  const storeId = params.get("storeId") ?? "";
  const date = params.get("date") ?? "";
  const day = new Date(`${date}T00:00:00.000Z`);
  if (!storeId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(day.getTime())) {
    return NextResponse.json({ error: "Faltan la tienda o la fecha." }, { status: 400 });
  }
  const retardos = Object.fromEntries(
    Array.from(await retardosAntesDe(storeId, day), ([userId, r]) => [
      userId,
      { previos: r.previos, yaJunto: puedeRegresarse(r, false), siLlegaTarde: puedeRegresarse(r, true) }
    ])
  );
  return NextResponse.json({ ok: true, limite: RETARDO_LIMIT, retardos });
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

  const outcome = await captureAttendance(parsed.data.storeId, parsed.data.entries);
  if (!outcome.ok) {
    return NextResponse.json({ error: "Hay filas invalidas.", detail: outcome.errors }, { status: 422 });
  }

  return NextResponse.json({ ok: true, ...outcome.result });
}
