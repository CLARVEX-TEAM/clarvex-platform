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

/** Se evalúa antes de que la normalización convierta vacíos en ceros. */
export function includesSalesInput(row: { dailySales?: unknown; transactions?: unknown; pieces?: unknown }) {
  return [row.dailySales, row.transactions, row.pieces]
    .some(value => value != null && String(value).trim() !== "");
}
