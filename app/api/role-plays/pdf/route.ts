import { NextResponse } from "next/server";
import { isApiError } from "@/lib/api";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { prisma } from "@/lib/prisma";
import { esGerencia, type Modalidad } from "@/lib/role-play";
import { rolePlaysPdf } from "@/lib/role-play-pdf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET ?ids=a,b,c — los role plays elegidos, llenos, en un solo PDF (una página
 * cada uno, en el orden pedido). Con `format=base64` devuelve JSON, que es como
 * lo baja Retool sin exponer su secreto al navegador.
 *
 * Gerencia exporta cualquiera de su tienda; cualquier otra persona, solo los
 * suyos. Un id ajeno no da error: simplemente no sale, igual que si no existiera.
 */
export async function GET(request: Request) {
  const session = await requireSessionOrRetool(request);
  if (isApiError(session)) return session;
  const url = new URL(request.url);
  const ids = (url.searchParams.get("ids") ?? "").split(",").map((id) => id.trim()).filter(Boolean).slice(0, 60);
  if (ids.length === 0) return NextResponse.json({ error: "Elige al menos un role play." }, { status: 400 });

  const [tienda, filas] = await Promise.all([
    prisma.store.findUnique({ where: { id: session.storeId }, select: { name: true } }),
    prisma.rolePlay.findMany({
      where: { id: { in: ids }, storeId: session.storeId, ...(esGerencia(session) ? {} : { evaluatedId: session.userId }) },
      select: {
        id: true, date: true, modality: true, checks: true, didWell: true, missed: true, improve: true,
        evaluatorSignature: true, evaluatedSignature: true,
        evaluator: { select: { name: true } },
        evaluated: { select: { name: true, role: true } }
      }
    })
  ]);
  if (filas.length === 0) return NextResponse.json({ error: "No se encontraron esos role plays." }, { status: 404 });

  const porId = new Map(filas.map((fila) => [fila.id, fila]));
  const ordenadas = ids.map((id) => porId.get(id)).filter((fila): fila is (typeof filas)[number] => Boolean(fila));

  const bytes = await rolePlaysPdf(ordenadas.map((fila) => ({
    tienda: tienda?.name ?? "",
    evaluado: { nombre: fila.evaluated.name, esAsesor: fila.evaluated.role === "ASESOR" },
    evaluador: { nombre: fila.evaluator.name },
    fecha: fila.date.toISOString().slice(0, 10),
    modalidad: fila.modality === "ACTUADO" ? "ACTUADO" : ("CON_CLIENTE" as Modalidad),
    marcados: Array.isArray(fila.checks) ? (fila.checks as string[]) : [],
    queHizoBien: fila.didWell,
    queDejo: fila.missed,
    comoMejorar: fila.improve,
    firmaEvaluador: fila.evaluatorSignature,
    firmaEvaluado: fila.evaluatedSignature
  })));

  const nombre = ordenadas.length === 1
    ? `ROLE-PLAY-${ordenadas[0]!.evaluated.name.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "")}-${ordenadas[0]!.date.toISOString().slice(0, 10)}.pdf`
    : `ROLE-PLAY-${ordenadas.length}.pdf`;

  if (url.searchParams.get("format") === "base64") {
    return NextResponse.json(
      { filename: nombre, base64: Buffer.from(bytes).toString("base64") },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Cache-Control": "private, no-store"
    }
  });
}
