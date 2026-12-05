import { NextResponse } from "next/server";
import { firmarLectura, centavos } from "@/lib/pos-corte";
import { z } from "zod";
import { requireAdminCapture } from "@/lib/admin-capture-auth";
import { avisoDeAusentes, quienFaltaEnElReporte } from "@/lib/pos-ausentes";
import { matchPosRows, posCaptureRows, type PosCapture } from "@/lib/pos-productivity";
import { isVisionConfigured, readPosReport } from "@/lib/pos-vision";
import { xstoreCaptureRows } from "@/lib/pos-xstore";
import { readXstoreReport } from "@/lib/pos-xstore-vision";
import { prisma } from "@/lib/prisma";
import { PERSON_WHERE } from "@/lib/store-people";
import { decodePosDocument, posFailureStore } from "@/lib/pos-failure-store";
import type { PosVisionTrace } from "@/lib/pos-vision-diagnostics";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Lee el reporte diario «Productividad del vendedor» del POS y devuelve las
 * filas listas para revisar: venta, tickets, piezas, bruto y descuento por
 * asesor.
 *
 * No guarda KPIs. Los rechazos conservan un diagnóstico privado temporal.
 * El guardado de ventas sigue siendo el de siempre
 * (`POST /api/admin/capture/kpis`), después de que quien captura vea la vista
 * previa. Leer y guardar separados es lo que permite confiar en una lectura
 * automática: si algo salió mal, se ve antes de que toque la base.
 *
 * Todo lo leído pasa por `posCaptureRows`, que comprueba las cuatro cuentas
 * internas del reporte. Un dígito mal leído rompe alguna y la carga se detiene.
 */
const bodySchema = z.object({
  supportsCuadre: z.boolean().optional(),
  supportsExternalReturns: z.boolean().optional(),
  storeId: z.string().min(1).max(64),
  /*
   * Qué informe es. Sin el campo, el de hoy, para que nada cambie hasta que la
   * captura sepa pedir otro. `xstore` es «Productividad de empleado» del punto
   * de venta de Axo One, desde enero de 2027: ver `lib/pos-xstore.ts`.
   */
  formato: z.enum(["productividad-vendedor", "xstore"]).default("productividad-vendedor"),
  // Captura del visor (~100 KB) o el PDF exportado (~32 KB). El techo deja margen.
  imageBase64: z.string().min(1).max(12_000_000),
  // Captura de pantalla o el PDF exportado: el lector acepta los dos.
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp", "application/pdf"]).default("image/png")
});

export async function POST(request: Request) {
  const unauthorized = requireAdminCapture(request);
  if (unauthorized) return unauthorized;

  if (!isVisionConfigured()) {
    return NextResponse.json({ error: "La lectura de capturas no está configurada en el servidor." }, { status: 503 });
  }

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

  const document = parsed.data.imageBase64.replace(/^data:.*?;base64,/, "");
  try { decodePosDocument(document); }
  catch { return NextResponse.json({ error: "El archivo no tiene una codificación válida." }, { status: 400 }); }
  const trace: PosVisionTrace = { attempts: [] };
  const reject = async (stage: "vision" | "validation" | "matching", error: string, detail: string[]) => {
    let diagnosticId: string | null = null;
    try {
      diagnosticId = await posFailureStore().save({
        storeId: store.id, mimeType: parsed.data.mimeType, documentBase64: document,
        stage, error: [error, ...detail].join("\n"), attempts: trace.attempts
      });
    } catch {
      // No imprimir el original, nombres, importes, salida de IA ni errores del SDK.
      console.warn("[pos-history] No se pudo conservar el diagnóstico de una lectura rechazada.");
    }
    return NextResponse.json({
      error, detail: [...detail, diagnosticId
        ? `Diagnóstico privado guardado. Folio: ${diagnosticId}.`
        : "No se pudo guardar el diagnóstico. Conserva el archivo original para revisión."],
      diagnosticId, diagnosticSaved: diagnosticId !== null
    }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  };
  // Lo que viene después --emparejar, ausentes, corte-- es igual para los dos
  // informes; solo cambia cómo se lee y se comprueba cada uno.
  let fecha: string;
  let storeNumber: string | null;
  let filas: PosCapture[];
  let conIva: number;
  if (parsed.data.formato === "xstore") {
    const read = await readXstoreReport(document, parsed.data.mimeType, trace);
    if (!read.ok) return reject("vision", "No se pudo leer el informe de Xstore.", [read.error]);
    const converted = xstoreCaptureRows(read.value);
    if (!converted.ok) {
      return reject("validation",
        converted.pendiente ? "Este informe de Xstore todavía no se puede capturar solo." : "La lectura no cuadra.",
        converted.error.split("\n"));
    }
    ({ rows: filas, conIva } = converted.value);
    fecha = read.value.from;
    storeNumber = read.value.storeNumber;
  } else {
    const read = await readPosReport(document, parsed.data.mimeType, trace);
    if (!read.ok) {
      return reject("vision", "No se pudo leer el reporte.", [read.error]);
    }

    const converted = posCaptureRows(read.value);
    if (!converted.ok) {
      return reject("validation", "La lectura no cuadra.", converted.error.split("\n"));
    }
    filas = converted.value;
    conIva = read.value.rows.reduce((s, f) => s + centavos(f.net), 0) / 100;
    fecha = read.value.from;
    storeNumber = read.value.storeNumber;
  }

  const people = await prisma.user.findMany({
    // `PERSON_WHERE` ya filtra activos y excluye al usuario del kiosko, que está
    // dado de alta como ASESOR y no es una persona — ver `lib/store-people`.
    where: { storeId: parsed.data.storeId, ...PERSON_WHERE },
    select: { id: true, name: true, employeeNumber: true }
  });
  const match = matchPosRows(filas, people);

  // Un nombre ambiguo detiene TODO: colgarle la venta del día a quien no es le
  // mueve el alcance y la comisión a dos personas a la vez.
  if (match.ambiguous.length > 0) {
    return reject("matching", "Hay nombres que encajan con varias personas.",
      match.ambiguous.map((item) => `«${item.name}» podría ser ${item.candidates.join(" o ")}.`));
  }

  const unknownNames = new Set(match.unmatched);
  const externalReturns = filas
    .filter(row => row.dailySales < 0 && unknownNames.has(row.name))
    .map(row => ({ posName: row.name, dailySales: row.dailySales }));

  if (externalReturns.length && !parsed.data.supportsExternalReturns) {
    return NextResponse.json({ error: "Actualiza la captura de KPIs para asignar las devoluciones externas antes de cargar el reporte." }, { status: 422 });
  }
  if (new Set(match.matched.map(item => item.user.id)).size !== match.matched.length) {
    return reject("matching", "Dos filas del POS coinciden con la misma persona.", ["Revisa los nombres antes de capturar la venta."]);
  }

  /*
   * ⚠️ **La única red contra una fila que el lector NUNCA VIO.**
   *
   * Las cuatro cuentas de `posCaptureRows` viven dentro de cada fila, así que
   * una fila entera perdida las pasa todas: las que quedan cuadran solas.
   * `unmatched` tampoco la ve — habla de nombres leídos que no se pudieron
   * emparejar, y aquí no hay nombre que reportar.
   *
   * El horario es la segunda opinión: lo captura otra persona por otra vía, así
   * que no es la misma lectura mirándose al espejo. Se compara contra la fecha
   * DEL REPORTE, no contra la que se esté capturando en pantalla.
   *
   * Avisa y no detiene: se puede trabajar y no vender. Ver `lib/pos-ausentes`.
   */
  const diaDelReporte = new Date(`${fecha}T00:00:00.000Z`);
  const horario = Number.isNaN(diaDelReporte.getTime())
    ? []
    : await prisma.schedule.findMany({
        where: { storeId: parsed.data.storeId, date: diaDelReporte, user: PERSON_WHERE },
        select: { userId: true, status: true, user: { select: { name: true } } }
      });
  /*
   * ⚠️ **Aparecer con la fila en CEROS cuenta como no aparecer.**
   *
   * Una fila leída entera en ceros pasa las cuatro cuentas del reporte --0-0=0
   * las dos veces, y con cero tickets las otras dos ni se ejecutan--, así que
   * es una lectura «válida» que no dice nada. Y es PEOR que no leer a esa
   * persona: se prellena un cero con toda confianza sobre alguien que pudo
   * haber vendido, y quien captura con prisa lo guarda sin mirar.
   *
   * Los dos casos pierden exactamente lo mismo, así que se avisan igual.
   */
  const conVenta = match.matched
    .filter((item) => item.row.transactions !== 0 || item.row.dailySales !== 0 || item.row.pieces !== 0)
    .map((item) => item.user.id);
  const scheduledMissing = quienFaltaEnElReporte(
    horario.map((fila) => ({ userId: fila.userId, name: fila.user.name, status: fila.status })),
    conVenta
  );

  let cuadre;
  if (parsed.data.supportsCuadre) {
    const previo = await prisma.posCorte.findFirst({ where: { storeId: store.id, date: diaDelReporte }, orderBy: { revision: "desc" } });
    const sinIva = filas.reduce((s, f) => s + centavos(f.dailySales), 0) / 100;
    const token = firmarLectura({ storeId: store.id, date: fecha, revision: previo?.revision ?? 0,
      conIva, sinIva, ventas: match.matched.map(({row, user}) => ({ employeeNumber: user.employeeNumber, dailySales: row.dailySales })),
      externas: externalReturns }, process.env.ADMIN_CAPTURE_SECRET!.trim());
    cuadre = { conIva, sinIva, token, anteriores: previo?.ajustes ?? [],
      sinAsignar: filas.filter(f => unknownNames.has(f.name) && f.dailySales > 0)
        .map(f => ({ posName: f.name, dailySales: f.dailySales })) };
  }
  return NextResponse.json({
    cuadre,
    ok: true,
    date: fecha,
    storeNumber,
    // Quien no aparece en el reporte NO se toca: no vendió o no trabajó, y eso
    // es distinto de ponerle cero a mano.
    entries: match.matched.map((item) => ({
      employeeNumber: item.user.employeeNumber,
      name: item.user.name,
      posName: item.row.name,
      dailySales: item.row.dailySales,
      transactions: item.row.transactions,
      pieces: item.row.pieces,
      grossSales: item.row.grossSales,
      discountAmount: item.row.discountAmount
    })),
    externalReturns,
    unmatched: match.unmatched,
    scheduledMissing,
    scheduledMissingNotice: avisoDeAusentes(scheduledMissing)
  });
}
