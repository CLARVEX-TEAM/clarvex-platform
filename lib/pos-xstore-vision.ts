import { z } from "zod";
import { leerDocumento } from "@/lib/pos-vision";
import { fechaDelInforme, xstoreReadingProblems, type XstoreReport } from "@/lib/pos-xstore";
import type { PosVisionTrace } from "@/lib/pos-vision-diagnostics";

/**
 * Lee «Productividad de empleado» de Xstore desde la captura o el PDF.
 *
 * Usa la MISMA maquinaria que el reporte de hoy (`leerDocumento`): Bedrock
 * primero, Gemini de red, relectura del original si las cuentas no cuadran y el
 * mismo registro privado de intentos. Lo único propio es qué se pide y cómo se
 * comprueba. Ver `lib/pos-xstore.ts` para las cuentas.
 */

const NUMBER = { type: "NUMBER" } as const;
const INTEGER = { type: "INTEGER" } as const;
const STRING = { type: "STRING" } as const;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    desde: STRING,
    hasta: STRING,
    storeNumber: STRING,
    total: {
      type: "OBJECT", nullable: true,
      properties: { returns: NUMBER, sales: NUMBER },
      required: ["returns", "sales"]
    },
    rows: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "STRING", nullable: true },
          name: STRING,
          transactions: INTEGER,
          avgArticles: NUMBER,
          avgAmount: NUMBER,
          discountPct: NUMBER,
          returnsPct: NUMBER,
          returns: NUMBER,
          sales: NUMBER
        },
        required: ["id", "name", "transactions", "avgArticles", "avgAmount", "discountPct", "returnsPct", "returns", "sales"]
      }
    }
  },
  required: ["desde", "hasta", "rows", "total"]
} as const;

const PROMPT = `Lee la tabla del informe "Productividad de empleado" del punto de venta Xstore y devuelve JSON.

Reglas:
- "desde" y "hasta" son las dos fechas de "Rango de fechas", copiadas TAL CUAL
  como aparecen, en DD/MM/AAAA (el día va primero). No las conviertas ni cambies
  su orden. Si solo aparece una fecha, ponla en las dos.
- "storeNumber" es el número que sigue a "Tienda:" arriba a la derecha (en
  "Tienda: 738 - GUESS PARQUE TOREO" es "738").
- Una entrada en "rows" por EMPLEADO. La fila "Total" del pie NO va en "rows":
  va aparte, en "total". Cópiala SIEMPRE: es lo único que permite comprobar
  después que no falte ningún empleado. Si no la alcanzas a ver, pon
  "total": null --nunca la calcules tú--.
- Un nombre largo puede ocupar dos renglones ("PROMOTOR, SOFIA" y debajo
  "ESMERALDA"): es UNA sola fila; junta el nombre completo.
- Copia el nombre TAL CUAL, aunque sea solo un apellido.
- "id" es la columna ID, como texto y con sus ceros a la izquierda ("0012345").
Correspondencia EXACTA con las columnas:
- transactions = Transacciones
- avgArticles = "Datos de media" / Artículos; avgAmount = "Datos de media" / Importe
- discountPct = "Datos de porcentaje" / Rebaja; returnsPct = "Datos de porcentaje" / Devoluciones
- returns = "Valor neto" / Devoluciones; sales = "Valor neto" / Ventas
- total.returns y total.sales = la fila "Total", bajo Devoluciones y Ventas de "Valor neto".
- Todos los importes como número, sin signo de pesos ni comas de miles.
  Copia el signo menos si lo ves.
- Copia los números exactamente como se ven. No calcules, no corrijas, no
  redondees.

⚠️ ANTES de responder, VERIFICA:
1. Por cada fila, sales / transactions = avgAmount (tolerancia 1 centavo).
2. Por cada fila, avgArticles × transactions da casi un número entero (las piezas).
3. La suma de "sales" de todas las filas da "total.sales" (unos centavos de diferencia por redondeo).
Si algo no cuadra, el número está mal leído: relee esa casilla con cuidado.`;

const SHAPE = `Devuelve SOLO el JSON, sin texto alrededor, con esta forma exacta
y estos nombres de campo:

{"desde":"09/07/2026","hasta":"09/07/2026","storeNumber":"738","rows":[{"id":"0012345","name":"PIÑA, JORGE RODRIGO","transactions":17,"avgArticles":2.76,"avgAmount":1599.92,"discountPct":0.00,"returnsPct":0.00,"returns":0.00,"sales":27198.67}],"total":{"returns":0.00,"sales":27198.67}}

⚠️ LOS IMPORTES LLEVAN DOS DECIMALES. Cópialos completos y lee cada número
dígito a dígito: 4,498 y 4,499 se ven casi iguales y no valen lo mismo. Lo que
escribas aquí se guarda y nadie lo va a comparar contra el informe.

⚠️ "transactions", "avgArticles" y "avgAmount" SOSTIENEN LA COMPROBACIÓN DEL
RESTO: son lo único que permite detectar un dígito mal leído en las ventas y
deducir las piezas. Cópialos exactos, sin redondear.`;

const RELECTURA = `La lectura anterior no superó la validación. Relee TODO el
documento original, prestando atención a las transacciones, a los dos promedios
y a las ventas completas de cada empleado. No reconstruyas un número a partir de
otros ni cambies valores para que cuadren: transcribe lo que realmente se ve.

Comprueba también que no se te haya quedado ningún empleado fuera --sobre todo
los que ocupan dos renglones-- y que la fila "Total" del pie esté copiada: si las
filas no suman ese total, falta alguna o hay un número mal leído.`;

const numero = (max: number) => z.number().min(-max).max(max);

const responseSchema = z.object({
  desde: z.string().max(32),
  hasta: z.string().max(32),
  storeNumber: z.union([z.string().max(32), z.number()]).nullable().optional(),
  rows: z.array(z.object({
    // A veces llega como número pese al esquema, y ahí ya perdió los ceros.
    id: z.union([z.string().max(32), z.number()]).nullable().optional(),
    name: z.string().min(1).max(120),
    transactions: z.number().int().min(0).max(100_000),
    avgArticles: numero(100_000),
    avgAmount: numero(100_000_000),
    discountPct: numero(1_000),
    returnsPct: numero(1_000),
    // Llega con el signo que se vea; solo interesa la magnitud.
    returns: numero(100_000_000),
    sales: numero(100_000_000)
  })).min(1).max(80),
  total: z.object({ returns: numero(1_000_000_000), sales: numero(1_000_000_000) }).nullable().optional()
});

export type XstoreValidation = { ok: true; value: XstoreReport } | { ok: false; reason: string; retryable?: boolean };

/** Del texto del modelo al informe, o por qué no. La misma puerta para los dos proveedores. */
export function validateXstoreText(text: string): XstoreValidation {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: "la respuesta no era JSON" };
  }

  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const campo = issue && issue.path.length > 0 ? issue.path.join(".") : "la respuesta";
    return { ok: false, reason: `${campo}: ${issue?.message ?? "no encaja"}` };
  }

  const from = fechaDelInforme(parsed.data.desde);
  const to = fechaDelInforme(parsed.data.hasta);
  if (!from || !to) {
    return { ok: false, reason: `las fechas «${parsed.data.desde}» y «${parsed.data.hasta}» no se pueden leer como DD/MM/AAAA` };
  }

  const value: XstoreReport = {
    from,
    to,
    storeNumber: parsed.data.storeNumber == null ? null : String(parsed.data.storeNumber),
    rows: parsed.data.rows.map((row) => ({
      id: row.id == null || String(row.id).trim() === "" ? null : String(row.id).trim(),
      name: row.name.trim(),
      transactions: row.transactions,
      avgArticles: row.avgArticles,
      avgAmount: row.avgAmount,
      discountPct: row.discountPct,
      returnsPct: Math.abs(row.returnsPct),
      returns: Math.abs(row.returns),
      sales: row.sales
    })),
    total: parsed.data.total ?? null
  };

  // Un informe de varios días es una elección equivocada en la caja, no una
  // lectura que mejore releyéndola.
  if (from !== to) {
    return {
      ok: false,
      retryable: false,
      reason: `El informe va del ${from} al ${to}. En «Rango de fechas» elige «Fecha específica» con un solo día: los de varios días vienen sumados.`
    };
  }

  const problems = xstoreReadingProblems(value);
  return problems.length > 0 ? { ok: false, reason: problems.join("\n") } : { ok: true, value };
}

export async function readXstoreReport(imageBase64: string, mimeType: string, trace?: PosVisionTrace) {
  return leerDocumento<XstoreReport>({
    prompt: PROMPT,
    relectura: RELECTURA,
    shape: SHAPE,
    responseSchema: RESPONSE_SCHEMA,
    candidate: validateXstoreText,
    errorTrasReleer:
      "No pudimos verificar todas las columnas del informe de Xstore tras releerlo; no se cambiaron cifras para hacerlas cuadrar. " +
      "Sube el PDF del informe de un solo día con la fila «Total» visible, o captura la venta a mano."
  }, imageBase64, mimeType, trace);
}
