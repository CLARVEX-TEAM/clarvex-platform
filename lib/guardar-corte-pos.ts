import type { z } from "zod";
import { prisma } from "./prisma";
import { captureKpis } from "./kpi-capture";
import type { KpiCaptureEntry, TrafficCaptureEntry } from "./kpi-capture-entry";
import { abrirLectura, centavos, ConflictoPos, corteInput, repartoEsperado } from "./pos-corte";
import { PERSON_WHERE } from "./store-people";

export async function guardarCortePos(storeId: string, corte: z.infer<typeof corteInput>,
  entries: KpiCaptureEntry[], traffic: TrafficCaptureEntry[]) {
  const lectura = abrirLectura(corte.token, process.env.ADMIN_CAPTURE_SECRET!.trim(), storeId);
  if ([...entries, ...traffic].some(entry => entry.date !== lectura.date))
    throw new ConflictoPos("La fecha del borrador no coincide con el reporte.");
  const date = new Date(lectura.date + "T00:00:00Z");
  const { ventas, ajustes } = repartoEsperado(lectura, corte.asignaciones);

  return prisma.$transaction(async tx => {
    const previo = await tx.posCorte.findFirst({ where: { storeId, date }, orderBy: { revision: "desc" } });
    if ((previo?.revision ?? 0) !== lectura.revision)
      throw new ConflictoPos("Se guardó otro corte de ese día. Vuelve a leer el reporte.");
    const equipo = await tx.user.findMany({ where: { storeId, ...PERSON_WHERE }, select: { employeeNumber: true, name: true } });
    const nombres = new Map(equipo.map(p => [p.employeeNumber, p.name]));
    if ([...ventas.keys(), ...entries.map(e => e.employeeNumber)].some(n => !nombres.has(n)))
      throw new ConflictoPos("La plantilla cambió. Revisa las personas asignadas.");

    const resultado = await captureKpis(storeId, entries, traffic, { db: tx, fromPos: true });
    if (!resultado.ok) throw new ConflictoPos(resultado.errors.join(" "));
    if (resultado.result.errors.length || resultado.result.employeesNotFound.length)
      throw new ConflictoPos("Hubo filas sin guardar. Revisa la captura.");
    const filas = await tx.kpi.findMany({ where: { storeId, date, user: PERSON_WHERE },
      select: { dailySales: true, user: { select: { employeeNumber: true } } } });
    const guardadas = new Map(filas.map(f => [f.user.employeeNumber, centavos(Number(f.dailySales))]));
    for (const [numero, esperada] of ventas) {
      if ((guardadas.get(numero) ?? 0) !== esperada)
        throw new ConflictoPos("La venta de " + nombres.get(numero) + " difiere de su reparto del POS.");
    }
    const total = [...guardadas.values()].reduce((a, b) => a + b, 0);
    if (total !== centavos(lectura.sinIva))
      throw new ConflictoPos("El total del borrador de la tienda difiere del POS. Revisa las filas.");
    await tx.posCorte.create({ data: { storeId, date, revision: lectura.revision + 1, actor: corte.actor,
      conIva: lectura.conIva, sinIva: lectura.sinIva,
      ajustes: ajustes.map(a => ({ ...a, nombre: nombres.get(a.employeeNumber)! })) } });
    return resultado;
  }, { isolationLevel: "Serializable", timeout: 50000 });
}
