import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Historico } from "@/lib/comparativo-mes";

/**
 * Venta diaria de antes de que Clarvex la guardara, para el comparativo del mes.
 *
 * ⚠️ Vive en el servidor, junto a las APK, y NO en el repositorio: son las
 * ventas de la tienda. Un archivo por tienda, `<storeId>.json`.
 */
const CARPETA = process.env.CLARVEX_COMPARATIVO_DIR ?? "/home/ubuntu/clarvex/compartido/comparativo";

const FECHA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ESQUEMA = z.object({
  /** Por inicio del mes retail: la meta que gerencia dice que falta cargar. */
  metaPendiente: z.record(FECHA, z.number().nonnegative()).default({}),
  dias: z.record(FECHA, z.object({
    venta: z.number(), meta: z.number(), tickets: z.number(), piezas: z.number(), trafico: z.number().nullable()
  }))
});

export async function leerHistorico(storeId: string, carpeta = CARPETA): Promise<{ metaPendiente: Record<string, number>; dias: Historico }> {
  const vacio = { metaPendiente: {}, dias: {} };
  // El id compone un nombre de archivo: nada de puntos ni diagonales.
  if (!/^[\w-]{1,64}$/.test(storeId)) return vacio;
  let texto: string;
  try {
    texto = await readFile(path.join(carpeta, `${storeId}.json`), "utf8");
  } catch {
    return vacio; // Lo normal: la mayoría de las tiendas no tiene.
  }
  try {
    return ESQUEMA.parse(JSON.parse(texto));
  } catch (error) {
    console.error("[comparativo] histórico ilegible", storeId, error instanceof Error ? error.name : "");
    return vacio;
  }
}
