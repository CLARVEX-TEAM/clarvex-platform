import { prisma } from "./prisma";
import { decidirOrigen, textoOrigen, type OrigenVenta } from "./origen-venta";
import { PERSON_WHERE } from "./store-people";

export type OrigenConTexto = OrigenVenta & { texto: string };

/** Última actualización de la venta de un día. No lleva importes: la puede ver todo el equipo. */
export async function origenDeLaVenta(storeId: string, dateKey: string): Promise<OrigenConTexto | null> {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  const [ventas, corte, lectura] = await Promise.all([
    prisma.kpi.aggregate({ where: { storeId, date, user: PERSON_WHERE }, _max: { salesCapturedAt: true } }),
    prisma.posCorte.findFirst({ where: { storeId, date }, orderBy: { revision: "desc" }, select: { createdAt: true } }),
    prisma.auditLog.findFirst({
      where: {
        storeId, action: "kpi.powerbi", entityId: dateKey, createdAt: { gte: date },
        // Una lectura que solo trajo tráfico no movió la venta.
        NOT: { detail: { startsWith: "0 personas" } }
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, detail: true }
    })
  ]);
  const origen = decidirOrigen({
    ventaEn: ventas._max.salesCapturedAt,
    corteEn: corte?.createdAt ?? null,
    powerBi: lectura ? { en: lectura.createdAt, detalle: lectura.detail } : null
  });
  return origen && { ...origen, texto: textoOrigen(origen, dateKey) };
}
