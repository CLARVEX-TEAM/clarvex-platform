/** Un cero confirmado vale. En históricos y hojas con metas anticipadas
 * solo inferimos captura cuando existe evidencia de operación. */
type SalesRow = {
  salesCapturedAt?: Date | null;
  captured?: boolean;
  dailySales: { toString(): string } | number | null;
  transactions: number;
  pieces: number;
  traffic?: number | null;
};

/** El tráfico es de la tienda y se repite en las filas individuales. */
export function hasIndividualCapture(row: SalesRow) {
  return Boolean(row.captured || row.salesCapturedAt) || Number(row.dailySales ?? 0) !== 0 ||
    row.transactions > 0 || row.pieces > 0;
}

export function hasSalesCapture(row: SalesRow) {
  return hasIndividualCapture(row) || (row.traffic ?? 0) > 0;
}

/** La ausencia de las tres cifras conserva una venta previa, incluso al editar la meta. */
export function includesSalesInput(row: { dailySales?: unknown; transactions?: unknown; pieces?: unknown }) {
  return [row.dailySales, row.transactions, row.pieces]
    .some(value => value != null && String(value).trim() !== "");
}

/** Retool convierte los tres campos vacíos en ceros. Solo un corte validado
 * o la corrección de una captura previa les da significado de venta. */
export function shouldCaptureSales(row: Pick<SalesRow, "dailySales" | "transactions" | "pieces">,
  context: { hasInput: boolean; fromPos: boolean; previouslyCaptured: boolean }) {
  return context.hasInput && (context.fromPos || context.previouslyCaptured || hasIndividualCapture(row));
}
