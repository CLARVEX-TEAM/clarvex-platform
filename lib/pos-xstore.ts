import type { PosCapture } from "@/lib/pos-productivity";

/**
 * Informe «Productividad de empleado» de Oracle Xstore, el punto de venta que
 * llega con Axo One en enero de 2027 (manual de administración, págs. 54-56).
 *
 * Sustituye al reporte «Productividad del vendedor» que hoy lee
 * `lib/pos-productivity.ts`, y NO se parece a él. Columnas:
 *
 * | Columna                          | Campo         |
 * |----------------------------------|---------------|
 * | ID                               | `id`          |
 * | Nombre                           | `name`        |
 * | Transacciones                    | `transactions`|
 * | Datos de media · Artículos       | `avgArticles` |
 * | Datos de media · Importe         | `avgAmount`   |
 * | Datos de porcentaje · Rebaja     | `discountPct` |
 * | Datos de porcentaje · Devoluciones | `returnsPct` |
 * | Valor neto · Devoluciones        | `returns`     |
 * | Valor neto · Ventas              | `sales`       |
 *
 * y un pie «Total» con las devoluciones y las ventas de toda la tienda.
 *
 * ⚠️ **Tiene MENOS cuentas que el reporte de hoy, y eso cambia cuánto se puede
 * confiar en una lectura.** El de hoy imprime unidades, bruto, descuento y neto,
 * y cuatro restas los atan entre sí. Este imprime casi solo promedios:
 *
 * - Las **piezas no vienen impresas**. Se deducen del promedio de artículos por
 *   las transacciones, y como ese promedio va a dos decimales el resultado es un
 *   entero único mientras haya menos de cien transacciones (ver
 *   `piezasDeLaFila`). Si el producto no cae cerca de un entero, el promedio o
 *   las transacciones se leyeron mal.
 * - Las **ventas** se atan al importe medio (ventas / transacciones).
 * - El **pie «Total»** es la única cuenta que mira el informe ENTERO: una fila
 *   que el lector no vio pasa todas las demás.
 * - **No hay bruto ni descuento en pesos**, solo el porcentaje de rebaja, y no
 *   está dicho sobre qué base. El margen de descuento NO se puede prellenar
 *   desde aquí: sale en `null`, igual que en una reversión del reporte de hoy.
 */

const VAT = 1.16;
const CENT = 0.011;

/**
 * ⚠️ **Lo que el manual NO dice y solo un informe real puede confirmar.**
 *
 * Las capturas del manual son de datos de prueba y no traen ni una devolución.
 * Adivinar cualquiera de estas dos cosas cuesta dinero de verdad, así que
 * mientras no se confirmen el informe se LEE y se COMPRUEBA, pero no se captura.
 */
export const XSTORE_SIN_CONFIRMAR = {
  /**
   * ¿«Valor neto · Ventas» trae IVA?
   *
   * Clarvex guarda la venta SIN IVA. Si el informe ya viene sin IVA y se
   * divide otra vez entre 1.16, la venta de cada persona queda un 14 % abajo, y
   * con ella el alcance y la comisión. Al revés, un 16 % arriba.
   *
   * Pista, no prueba: en «Resumen de ventas rápidas» Xstore llama «netas» a las
   * ventas SIN impuesto (brutas − impuesto = netas). Si «neto» significa lo
   * mismo aquí, la respuesta es `false`.
   *
   * **Cómo confirmarlo:** sacar el mismo día «Productividad de empleado» y
   * «Ventas rápidas». Si el Total de ventas coincide con «Ventas netas», va
   * `false`; si coincide con «Ventas brutas», `true`.
   */
  ventasIncluyenIva: null as boolean | null
};

export type XstoreRow = {
  /** El ID de empleado de Xstore, como texto y con sus ceros. */
  id: string | null;
  name: string;
  transactions: number;
  avgArticles: number;
  avgAmount: number;
  discountPct: number;
  returnsPct: number;
  /** Solo la magnitud; el sentido ya lo da la columna. */
  returns: number;
  /** Con signo. */
  sales: number;
};

export type XstoreTotal = { returns: number; sales: number };

export type XstoreReport = {
  /** YYYY-MM-DD, ya convertidas desde el DD/MM/AAAA del informe. */
  from: string;
  to: string;
  storeNumber: string | null;
  rows: XstoreRow[];
  total: XstoreTotal | null;
};

const round2 = (value: number) => Math.round(value * 100) / 100;
const close = (left: number, right: number, tolerance = CENT) => Math.abs(left - right) <= tolerance;

/**
 * «06/07/2026» → «2026-07-06». Día PRIMERO, como se escribe en México.
 *
 * ⚠️ La conversión se hace AQUÍ y no se le pide al modelo. Si el modelo
 * convierte, «06/07» se le puede volver 7 de junio, y una venta capturada en el
 * día equivocado es una escritura legítima que nadie detecta. Copiar el texto
 * tal cual es una tarea de transcripción; reordenarlo, no.
 */
export function fechaDelInforme(texto: string): string | null {
  const match = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(texto);
  if (!match) return null;
  const [dia, mes, anio] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (fecha.getUTCFullYear() !== anio || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) return null;
  return `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/**
 * Las piezas de la fila, deducidas de «Artículos» (promedio) × transacciones.
 *
 * El promedio viene redondeado a dos decimales, así que el valor verdadero está
 * a menos de medio centésimo del impreso. Con menos de cien transacciones dos
 * enteros consecutivos quedan a más de un centésimo de distancia en el
 * promedio, así que cabe UNO como mucho. Con cien o más podrían caber dos, y
 * entonces no se adivina.
 *
 * `null` = no hay un entero que encaje: algo se leyó mal.
 */
export function piezasDeLaFila(row: Pick<XstoreRow, "transactions" | "avgArticles">): number | null {
  if (row.transactions === 0) return row.avgArticles === 0 ? 0 : null;
  if (row.transactions >= 100) return null;
  const piezas = Math.round(row.avgArticles * row.transactions);
  return Math.abs(piezas / row.transactions - row.avgArticles) <= 0.005 + 1e-9 ? piezas : null;
}

/** Las cuentas de UNA fila. Si falla alguna, la lectura no es de fiar. */
export function xstoreRowProblems(row: XstoreRow): string[] {
  const problems: string[] = [];
  const who = row.name || "(sin nombre)";

  if (!Number.isInteger(row.transactions) || row.transactions < 0) {
    problems.push(`${who}: ${row.transactions} transacciones no es un número posible.`);
    return problems;
  }
  for (const [columna, valor] of [["Rebaja", row.discountPct], ["Devoluciones", row.returnsPct]] as const) {
    if (valor < 0 || valor > 100) problems.push(`${who}: el porcentaje de ${columna} (${valor}) no está entre 0 y 100.`);
  }

  if (row.transactions > 0) {
    if (!close(row.sales / row.transactions, row.avgAmount)) {
      problems.push(`${who}: las ventas ${row.sales} entre ${row.transactions} transacciones no dan el importe medio ${row.avgAmount}.`);
    }
    if (row.avgArticles < 0) {
      problems.push(`${who}: el promedio de artículos ${row.avgArticles} es negativo.`);
    } else if (piezasDeLaFila(row) === null) {
      problems.push(
        row.transactions >= 100
          ? `${who}: con ${row.transactions} transacciones el promedio de artículos no basta para saber las piezas.`
          : `${who}: ${row.avgArticles} artículos de media por ${row.transactions} transacciones no da un número entero de piezas.`
      );
    }
  } else {
    // Sin transacciones no hay de dónde salgan ventas ni piezas.
    if (row.sales !== 0) problems.push(`${who}: hay ventas con 0 transacciones.`);
    if (row.avgArticles !== 0 || row.avgAmount !== 0) problems.push(`${who}: hay promedios con 0 transacciones.`);
  }

  // Sin devoluciones, una venta negativa no tiene de dónde salir.
  if (row.sales < 0 && row.returns === 0) problems.push(`${who}: venta negativa sin devoluciones.`);
  return problems;
}

/**
 * ¿Las filas leídas dan el Total que imprime el informe?
 *
 * Cada fila viene redondeada a centavos por su lado y el Total sale de la suma
 * sin redondear, así que pueden diferir medio centavo por fila. En el ejemplo
 * del manual, once filas suman 47,120.80 y el Total dice 47,120.79.
 */
export function xstoreTotalProblems(rows: XstoreRow[], total: XstoreTotal): string[] {
  const tolerancia = 0.005 * rows.length + CENT;
  const problemas: string[] = [];
  const ventas = rows.reduce((suma, fila) => suma + fila.sales, 0);
  const devoluciones = rows.reduce((suma, fila) => suma + fila.returns, 0);
  if (!close(ventas, total.sales, tolerancia)) {
    problemas.push(`Ventas: las ${rows.length} filas suman ${round2(ventas)} y el Total dice ${total.sales}.`);
  }
  if (!close(devoluciones, Math.abs(total.returns), tolerancia)) {
    problemas.push(`Devoluciones: las ${rows.length} filas suman ${round2(devoluciones)} y el Total dice ${Math.abs(total.returns)}.`);
  }
  return problemas;
}

/**
 * ¿La LECTURA es de fiar? Es lo que decide si el lector vuelve a transcribir.
 *
 * Va aparte de `xstoreCaptureRows` a propósito: aquí solo entra lo que una
 * relectura puede arreglar. Lo que está pendiente de confirmar no es un error
 * de lectura, y reintentarlo sería pagar otra llamada para obtener lo mismo.
 */
export function xstoreReadingProblems(report: XstoreReport): string[] {
  if (report.rows.length === 0) return ["El informe no trae ningún empleado."];
  const problems = report.rows.flatMap((row) => xstoreRowProblems(row));

  const nombres = report.rows.map((row) => row.name.trim().toUpperCase());
  const repetido = nombres.find((name, index) => nombres.indexOf(name) !== index);
  if (repetido) problems.push(`El empleado «${repetido}» aparece dos veces.`);

  /*
   * ⚠️ Sin el pie no se acepta, por la misma razón que en el reporte de hoy:
   * todo lo de arriba vive dentro de cada fila, así que una fila que el lector
   * no vio pasa todas las cuentas y el día entra de menos.
   */
  if (!report.total) {
    problems.push("No se leyó la fila «Total» del pie, que es la que permite comprobar que no falte ningún empleado.");
  } else {
    problems.push(...xstoreTotalProblems(report.rows, report.total));
  }
  return problems;
}

export type XstoreCapture = {
  rows: PosCapture[];
  /** Total del día CON IVA, para el corte. */
  conIva: number;
};

export type XstoreOutcome =
  | { ok: true; value: XstoreCapture }
  | { ok: false; error: string; pendiente?: true };

/**
 * Del informe leído a las filas que captura Clarvex, o por qué no.
 *
 * Como `posCaptureRows`: no devuelve nada a medias. Una venta mal leída se
 * arrastra al alcance y a la comisión, y para cuando alguien lo note ya se pagó.
 */
export function xstoreCaptureRows(
  report: XstoreReport,
  opciones: { ventasIncluyenIva?: boolean | null } = {}
): XstoreOutcome {
  if (report.from !== report.to) {
    return {
      ok: false,
      error: `El informe va del ${report.from} al ${report.to}. En «Rango de fechas» elige «Fecha específica» con un solo día: los de varios días vienen sumados.`
    };
  }

  const problems = xstoreReadingProblems(report);
  if (problems.length > 0) {
    return { ok: false, error: `Las cuentas del informe no cuadran, así que la lectura no es de fiar:\n${problems.join("\n")}` };
  }

  const ventasDelDia = round2(report.rows.reduce((suma, fila) => suma + fila.sales, 0));
  const resumen = `Se leyó bien: ${report.rows.length} empleados y ${ventasDelDia.toFixed(2)} de ventas.`;

  /*
   * ⚠️ **Una devolución detiene la captura automática, y es a propósito.**
   *
   * Con devoluciones hay dos cosas que el manual no aclara: si «Ventas» ya
   * viene neta de lo devuelto, y si el promedio de «Artículos» cuenta las
   * piezas devueltas. La segunda importa por el kardex: sus piezas tienen que
   * ser las VENDIDAS, y la devolución entra aparte como su propio movimiento.
   * Contarla en los dos sitios devuelve la mercancía al inventario dos veces, y
   * el descuadre no aparece hasta el conteo físico.
   *
   * Cuando llegue un informe real con una devolución, se escribe aquí cómo se
   * reparte. Hasta entonces, ese día se captura a mano.
   */
  const conDevolucion = report.rows.filter((row) => row.returns !== 0 || row.returnsPct !== 0);
  if (conDevolucion.length > 0) {
    return {
      ok: false,
      pendiente: true,
      error:
        `${resumen} Pero ${conDevolucion.map((row) => row.name).join(", ")} ${conDevolucion.length === 1 ? "tiene" : "tienen"} devoluciones, ` +
        "y todavía no está confirmado cómo las cuenta Xstore en las ventas y en las piezas. Captura este día a mano."
    };
  }

  const ventasIncluyenIva = opciones.ventasIncluyenIva !== undefined
    ? opciones.ventasIncluyenIva
    : XSTORE_SIN_CONFIRMAR.ventasIncluyenIva;
  if (ventasIncluyenIva === null) {
    return {
      ok: false,
      pendiente: true,
      error:
        `${resumen} Pero todavía no está confirmado si Xstore da esas ventas con IVA o sin IVA, y adivinarlo movería ` +
        "la venta de cada persona un 14 %. Compáralas con «Ventas rápidas» del mismo día y avísale a soporte; mientras, captura a mano."
    };
  }

  return {
    ok: true,
    value: {
      conIva: ventasIncluyenIva ? ventasDelDia : round2(ventasDelDia * VAT),
      rows: report.rows.map((row) => ({
        name: row.name,
        posId: row.id,
        dailySales: ventasIncluyenIva ? round2(row.sales / VAT) : round2(row.sales),
        transactions: row.transactions,
        // `xstoreReadingProblems` ya pasó, así que aquí nunca es null.
        pieces: piezasDeLaFila(row) ?? 0,
        // Solo hay porcentaje de rebaja, sin base declarada: no hay margen.
        grossSales: null,
        discountAmount: null
      }))
    }
  };
}
