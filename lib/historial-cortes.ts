import { prisma } from "./prisma";

export function historialDeCortes(storeId: string, date: Date) {
  return prisma.posCorte.findMany({ where: { storeId, date }, orderBy: { revision: "desc" },
    select: { revision: true, actor: true, createdAt: true, conIva: true, sinIva: true, ajustes: true } });
}
