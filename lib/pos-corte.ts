import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const money = z.number().finite().min(-1e10).max(1e10);
const name = z.string().trim().min(1).max(160);
export const asignacionPos = z.object({ posName: name, employeeNumber: name, base: money.optional() });
export const corteInput = z.object({ token: z.string().min(1).max(120000), actor: name,
  asignaciones: z.array(asignacionPos).max(400) });
const lectura = z.object({ storeId: name, date: z.iso.date(), revision: z.number().int().nonnegative(),
  conIva: money, sinIva: money,
  ventas: z.array(z.object({ employeeNumber: name, dailySales: money })).max(400),
  externas: z.array(z.object({ posName: name, dailySales: money.negative() })).max(400) });
export type LecturaCorte = z.infer<typeof lectura>;
export const centavos = (valor: number) => Math.round(valor * 100);
export class ConflictoPos extends Error {}

export function firmarLectura(datos: LecturaCorte, secreto: string) {
  const cuerpo = Buffer.from(JSON.stringify(datos)).toString("base64url");
  const firma = createHmac("sha256", secreto).update("corte-pos/v1:" + cuerpo).digest("base64url");
  return cuerpo + "." + firma;
}
export function abrirLectura(token: string, secreto: string, tienda: string): LecturaCorte {
  const [cuerpo, firma, extra] = token.split(".");
  if (cuerpo && firma && extra === undefined) {
    const esperada = createHmac("sha256", secreto).update("corte-pos/v1:" + cuerpo).digest();
    const recibida = Buffer.from(firma, "base64url");
    if (esperada.length === recibida.length && timingSafeEqual(esperada, recibida)) {
      const datos = lectura.parse(JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8")));
      if (datos.storeId === tienda) return datos;
    }
  }
  throw new ConflictoPos("Vuelve a leer el reporte de esta tienda.");
}
export function repartoEsperado(datos: LecturaCorte, asignaciones: z.infer<typeof asignacionPos>[]) {
  const elecciones = new Map(asignaciones.map(a => [a.posName, a]));
  if (elecciones.size !== datos.externas.length || asignaciones.length !== elecciones.size)
    throw new ConflictoPos("Revisa todas las devoluciones del corte.");
  const ventas = new Map(datos.ventas.map(f => [f.employeeNumber, centavos(f.dailySales)]));
  const bases = new Map<string, number>();
  const ajustes = datos.externas.map(fila => {
    const a = elecciones.get(fila.posName);
    if (!a) throw new ConflictoPos("Falta asignar una devolución.");
    if (!ventas.has(a.employeeNumber)) {
      if (a.base === undefined) throw new ConflictoPos("Confirma la venta previa del colaborador sin fila.");
      bases.set(a.employeeNumber, a.base);
      ventas.set(a.employeeNumber, centavos(a.base));
    }
    if (a.base !== undefined && bases.get(a.employeeNumber) !== a.base)
      throw new ConflictoPos("Las bases del reparto no coinciden.");
    ventas.set(a.employeeNumber, ventas.get(a.employeeNumber)! + centavos(fila.dailySales));
    return { ...a, dailySales: fila.dailySales };
  });
  return { ventas, ajustes };
}
