/**
 * Reporte «Productividad del vendedor sin no mercancía» del POS.
 *
 * Es la fuente diaria de venta, tickets y piezas por asesor, y de paso del
 * bruto y el descuento con los que sale el margen. Este módulo NO lee el
 * archivo: recibe las filas ya extraídas —del PDF o de una captura de
 * pantalla— y se encarga de lo que de verdad importa, que es **no dar por
 * buena una lectura equivocada**.
 *
 * El reporte trae cuatro cuentas que tienen que cuadrar en cada fila. Se
 * comprueban todas: si un dígito se leyó mal, alguna se rompe. Por eso una
 * captura de pantalla es aceptable aquí y no un acto de fe.
 *
 * ⚠️ **La venta del POS trae IVA y Clarvex la guarda SIN IVA.** Verificado
 * contra el 8 de agosto de 2026: 17,697.16 del reporte son los 15,256.17 que
 * quedaron capturados. El bruto y el descuento, en cambio, se guardan **con
 * IVA**, tal cual los da el reporte — también verificado contra la base.
 */

/** Divisor del IVA. Al margen no le afecta (es un cociente), a la venta sí. */
const VAT = 1.16;

/** Centavo de tolerancia: el reporte ya viene redondeado a dos decimales. */
const CENT = 0.011;

export type PosRow = {
  /** Tal como sale del reporte: «APELLIDO, NOMBRE», a veces cortado. */
  name: string;
  tickets: number;
  units: number;
  unitsReturned: number;
  gross: number;
  /**
   * Solo la MAGNITUD; la dirección la decide `discountAsReduction`.
   *
   * El reporte casi siempre lo muestra en negativo, y el prompt pide copiarlo
   * en positivo, pero ninguna de las dos cosas es de fiar por sí sola.
   */
  discount: number;
  afterDiscount: number;
  returns: number;
  net: number;
  avgUnits: number;
  avgAmount: number;
};

/**
 * La fila «Promedio» del pie del reporte.
 *
 * ⚠️ **Es la única comprobación que mira el reporte ENTERO**, y durante meses se
 * tiró a la basura: el prompt decía «NO incluyas la fila Promedio».
 *
 * Las cuatro cuentas de `rowProblems` viven todas DENTRO de cada fila, así que
 * una fila entera que el lector no vio las pasa todas —las que quedan cuadran
 * solas— y el día se captura de menos sin que nada lo delate. Esta media es la
 * que lo caza, porque **depende de CUÁNTAS filas hay**.
 *
 * Medido contra cinco reportes reales de TH San Agustín (4, 5, 6, 7 y 9 de
 * septiembre de 2026): la media es exacta al centavo en las columnas de dinero
 * y los enteros salen redondeados. Con cuatro vendedores caza una fila perdida
 * por ~$700 de desviación y un error de UN PESO por $0.25.
 */
export type PosPromedio = {
  tickets: number;
  units: number;
  gross: number;
  afterDiscount: number;
  net: number;
  avgUnits: number;
  avgAmount: number;
};

export type PosReport = {
  /** Del encabezado: «Desde» y «Hasta». Tienen que ser el MISMO día. */
  from: string;
  to: string;
  storeNumber: string | null;
  rows: PosRow[];
  /** La fila «Promedio» del pie. Ver `PosPromedio`. */
  promedio?: PosPromedio | null;
};

export type PosOutcome<T> = { ok: true; value: T } | { ok: false; error: string };

/** Fila lista para capturar, ya convertida a lo que guarda Clarvex. */
export type PosCapture = {
  name: string;
  /**
   * El ID de empleado que imprime el POS, si lo imprime. El reporte de hoy no
   * lo trae; el informe de Xstore sí. Ver `matchPosRows`.
   */
  posId?: string | null;
  /** Venta SIN IVA. */
  dailySales: number;
  transactions: number;
  pieces: number;
  /**
   * Bruto y descuento CON IVA, como los da el reporte.
   *
   * **Nulos cuando el descuento del día es una reversión** (ver
   * `discountAsReduction`): ahí el descuento no es de este día, sino de la
   * venta que se devolvió, y dividirlo por el bruto de hoy no da un margen.
   * Van los dos o no va ninguno — con uno solo no hay margen que calcular.
   */
  grossSales: number | null;
  discountAmount: number | null;
};

const round2 = (value: number) => Math.round(value * 100) / 100;
const close = (left: number, right: number, tolerance = CENT) => Math.abs(left - right) <= tolerance;

/**
 * La rebaja del día, **con signo**.
 *
 * ⚠️ La columna «Ventas Descuento» casi siempre es una rebaja y el reporte la
 * muestra en negativo. Pero un día de pura devolución la muestra al REVÉS: al
 * devolverse una prenda rebajada, su descuento se revierte y entonces SUMA.
 * Pasó el 27 de agosto de 2026 —una asesora con un solo ticket, de devolución—
 * y tumbó la captura del día entero, incluidas las dos filas que sí cuadraban.
 *
 * El signo NO se toma de lo que devuelve el lector. El prompt le pide magnitud,
 * así que copiarlo tal cual dejaría cada día normal a merced de que el modelo
 * respete una instrucción. Se deduce de la cuenta del propio reporte: el bruto
 * menos la rebaja tiene que dar el importe posterior al descuento.
 *
 * La MAGNITUD sigue verificada igual que antes —es la que se lee mal cuando se
 * lee mal un dígito—; lo único que se deduce aquí es la dirección. Y no hay
 * empate posible: las dos opciones solo coinciden cuando la rebaja es cero.
 */
export function discountAsReduction(row: PosRow): number | null {
  const magnitude = Math.abs(row.discount);
  if (close(row.gross - magnitude, row.afterDiscount)) return magnitude;
  if (close(row.gross + magnitude, row.afterDiscount)) return -magnitude;
  return null;
}

/**
 * Las cuatro cuentas internas del reporte. Es la red que sostiene todo: sin
 * ellas, leer una captura de pantalla sería confiar y ya.
 */
export function rowProblems(row: PosRow): string[] {
  const problems: string[] = [];
  const who = row.name || "(sin nombre)";

  if (discountAsReduction(row) === null) {
    problems.push(`${who}: bruto ${row.gross} y descuento ${row.discount} no dan ${row.afterDiscount}.`);
  }
  if (!close(row.afterDiscount - row.returns, row.net)) {
    problems.push(`${who}: al restar devoluciones ${row.returns} no da el neto ${row.net}.`);
  }
  if (row.tickets > 0) {
    /*
     * ⚠️ El promedio de unidades del reporte va sobre las unidades NETAS, no
     * sobre las vendidas.
     *
     * Con devoluciones de por medio: 9 vendidas, 4 devueltas y 3 tickets dan
     * 1.67, no 3.00. Comprobarlo contra las brutas detenía capturas buenas
     * justo los días en que hubo una devolución — que son los días en que más
     * cuidado hay que tener con los números.
     *
     * Dos decimales de tolerancia: el reporte redondea los promedios.
     */
    const netUnits = row.units - row.unitsReturned;
    if (!close(netUnits / row.tickets, row.avgUnits, 0.011)) {
      problems.push(
        row.unitsReturned > 0
          ? `${who}: ${row.units} unidades menos ${row.unitsReturned} devueltas, entre ${row.tickets} tickets, no da ${row.avgUnits}.`
          : `${who}: ${row.units} unidades entre ${row.tickets} tickets no da ${row.avgUnits}.`
      );
    }
    if (!close(row.net / row.tickets, row.avgAmount, 0.011)) {
      problems.push(`${who}: el neto entre ${row.tickets} tickets no da ${row.avgAmount}.`);
    }
  } else {
    /*
     * ⚠️ **Con 0 tickets, las DOS comprobaciones de arriba no se ejecutan.**
     *
     * Y son las únicas que miran `units`: dividir entre los tickets es lo que
     * ata las unidades a un número impreso aparte. Sin ellas, `units` entra sin
     * que nadie la haya mirado —una fila con 0 tickets y 37 unidades pasaba
     * entera— y esas 37 bajan al kardex como piezas vendidas.
     *
     * No se puede vender una unidad sin una transacción, así que con cero
     * tickets las unidades tienen que ser cero. No se comprueban aquí las
     * DEVUELTAS: no está confirmado que una devolución genere ticket en este
     * POS, y `unitsReturned` no baja al kardex —solo participa en la cuenta del
     * promedio—, así que exigirlo arriesgaría bloquear un día legítimo a cambio
     * de nada.
     */
    if (row.net !== 0) problems.push(`${who}: hay venta con 0 tickets.`);
    if (row.units !== 0) problems.push(`${who}: hay ${row.units} unidades con 0 tickets.`);
  }
  /*
   * El descuento NO entra aquí: su signo es informativo y lo resuelve
   * `discountAsReduction`. Los de abajo sí son imposibles — una devolución vive
   * en su propia columna, no en el bruto.
   */
  if (row.tickets < 0 || row.units < 0 || row.gross < 0) {
    problems.push(`${who}: hay cantidades negativas.`);
  }
  return problems;
}

/**
 * ¿Las filas leídas dan la media que el propio reporte imprime?
 *
 * ⚠️ **Se comprueban SIETE columnas y no las diez.** `discount`, `returns` y
 * `unitsReturned` se quedan fuera a propósito: el reporte las imprime en
 * negativo y el prompt las pide en magnitud, así que su signo aquí sería una
 * fuente de rechazos falsos. Y no hacen falta — `rowProblems` ya las ata a
 * `gross`, `afterDiscount` y `net` fila por fila, y esas tres SÍ se comprueban
 * aquí. Validar los extremos de una resta valida la resta.
 *
 * Las tolerancias no son un número al azar:
 *
 * - **Dinero**: la media es exacta al centavo; el margen cubre el redondeo a dos
 *   decimales del propio reporte (medido: la mayor desviación real fue medio
 *   centavo).
 * - **Enteros**: el reporte redondea la media a entero --6.5 unidades salen
 *   como 7-- así que el margen es de medio, más un pelo. Aquí no se puede
 *   apretar; el peso lo llevan las columnas de dinero.
 */
export function promedioProblemas(rows: PosRow[], promedio: PosPromedio): string[] {
  if (rows.length === 0) return ["no hay filas que comparar contra el promedio"];

  const media = (saca: (fila: PosRow) => number) => rows.reduce((total, fila) => total + saca(fila), 0) / rows.length;
  const problemas: string[] = [];

  const dinero: Array<[string, number, number]> = [
    ["Bruto Ventas", media((f) => f.gross), promedio.gross],
    ["Ventas posteriores Descuentos", media((f) => f.afterDiscount), promedio.afterDiscount],
    ["Neto Ventas", media((f) => f.net), promedio.net],
    ["Prom. Unidades", media((f) => f.avgUnits), promedio.avgUnits],
    ["Prom. Monto", media((f) => f.avgAmount), promedio.avgAmount]
  ];
  for (const [columna, calculada, impresa] of dinero) {
    if (!close(calculada, impresa)) {
      problemas.push(
        `${columna}: las ${rows.length} filas promedian ${round2(calculada)} y el reporte imprime ${impresa}.`
      );
    }
  }

  const enteros: Array<[string, number, number]> = [
    ["Tickets", media((f) => f.tickets), promedio.tickets],
    ["Unidades Vendido", media((f) => f.units), promedio.units]
  ];
  for (const [columna, calculada, impresa] of enteros) {
    if (Math.abs(calculada - impresa) > 0.5 + CENT) {
      problemas.push(
        `${columna}: las ${rows.length} filas promedian ${round2(calculada)} y el reporte imprime ${impresa}.`
      );
    }
  }

  return problemas;
}

/**
 * Convierte el reporte en filas listas para capturar, o explica por qué no.
 *
 * No devuelve nada a medias: si una sola fila no cuadra, se detiene entera. Una
 * venta mal leída se arrastra al alcance y a la comisión, y para cuando alguien
 * lo note ya se pagó.
 */
export function posCaptureRows(report: PosReport): PosOutcome<PosCapture[]> {
  if (report.rows.length === 0) return { ok: false, error: "El reporte no trae ningún vendedor." };

  // Un reporte de varios días trae datos SUMADOS: capturarlos como si fueran de
  // un día metería la venta de toda la semana en una sola fecha.
  if (report.from !== report.to) {
    return {
      ok: false,
      error: `El reporte va del ${report.from} al ${report.to}. Saca el reporte de un solo día: los de varios días vienen sumados.`
    };
  }

  const problems = report.rows.flatMap((row) => rowProblems(row));
  if (problems.length > 0) {
    return { ok: false, error: `Las cuentas del reporte no cuadran, así que la lectura no es de fiar:\n${problems.join("\n")}` };
  }

  const repeated = report.rows
    .map((row) => normalize(row.name))
    .find((name, index, list) => list.indexOf(name) !== index);
  if (repeated) return { ok: false, error: `El vendedor «${repeated}» aparece dos veces en el reporte.` };

  /*
   * ⚠️ **Sin la fila «Promedio» no se acepta la lectura.**
   *
   * Es la ÚNICA comprobación que mira el reporte entero: todo lo de arriba vive
   * dentro de cada fila, así que una fila que el lector no vio pasa las cuatro
   * cuentas y el día entra de menos. Dejarla opcional sería dejar esa puerta
   * abierta justo cuando quien captura va con prisa y no revisa.
   *
   * Un fallo aquí no es definitivo: `readPosReport` vuelve a transcribir el
   * documento, así que una lectura que se saltó el pie se corrige sola.
   */
  if (!report.promedio) {
    return {
      ok: false,
      error:
        "No se leyó la fila «Promedio» del pie del reporte, que es la que permite comprobar que no falte ningún vendedor. Manda la captura con el pie de la tabla incluido."
    };
  }

  const desviadas = promedioProblemas(report.rows, report.promedio);
  if (desviadas.length > 0) {
    return {
      ok: false,
      error:
        `Las ${report.rows.length} filas leídas no dan el promedio que imprime el reporte, así que falta alguna o hay un número mal leído:\n${desviadas.join("\n")}`
    };
  }

  return {
    ok: true,
    value: report.rows.map((row) => {
      // `rowProblems` ya paso, asi que aqui nunca es null.
      const reduction = discountAsReduction(row) ?? 0;
      const reversion = reduction < 0;
      return {
        name: row.name,
        dailySales: round2(row.net / VAT),
        transactions: row.tickets,
        pieces: row.units,
        grossSales: reversion ? null : row.gross,
        discountAmount: reversion ? null : reduction
      };
    })
  };
}

/* ─── Emparejar con la plantilla de la tienda ────────────────────────────── */

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ,]/g, "")
    .trim();
}

function commonPrefix(left: string, right: string): number {
  let index = 0;
  while (index < left.length && index < right.length && left[index] === right[index]) index += 1;
  return index;
}

/**
 * ¿Difieren en UNA sola letra? (una de más, una de menos, o una cambiada)
 *
 * Se escribe a mano en vez de una distancia de edición completa porque solo
 * interesa el caso de una errata: con un recorrido lineal basta y no hay que
 * elegir un umbral.
 */
function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;

  const [corto, largo] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  let j = 0;
  let fallos = 0;

  while (i < corto.length && j < largo.length) {
    if (corto[i] === largo[j]) {
      i += 1;
      j += 1;
      continue;
    }
    fallos += 1;
    if (fallos > 1) return false;
    // Si son igual de largos, la letra esta cambiada; si no, sobra en el largo.
    if (corto.length === largo.length) i += 1;
    j += 1;
  }
  return fallos + (largo.length - j) + (corto.length - i) <= 1;
}

/**
 * ¿Estos dos apellidos son el mismo?
 *
 * No se puede comparar por igualdad. El visor del POS **corta** los nombres
 * («POPOCA, WAIRA ZITLAL») y además estropea la Ñ («TREVIÃO» por TREVIÑO), así
 * que se compara por prefijo: cinco letras, o el apellido entero si es más
 * corto. Menos de tres letras nunca empareja — con dos, media tienda encaja.
 *
 * ⚠️ El prefijo NO basta cuando el lector mete una letra a mitad de palabra.
 * Paso el 26 de agosto de 2026: leyó «POPCOCA» por POPOCA y el prefijo comun
 * se quedo en 3 letras, asi que Waira no se emparejo y su venta del dia no se
 * cargo. Por eso se acepta ademas una sola errata.
 *
 * Se exige que el apellido tenga al menos cinco letras para esa tolerancia: en
 * uno corto, una letra de diferencia puede ser otra persona. Y aunque se cuele
 * un parecido, `matchPosRows` rechaza lo ambiguo antes de asignar nada.
 */
export function sameSurname(left: string, right: string): boolean {
  const a = normalize(left);
  const b = normalize(right);
  const required = Math.min(5, a.length, b.length);
  if (required < 3) return false;
  if (commonPrefix(a, b) >= required) return true;
  return Math.min(a.length, b.length) >= 5 && withinOneEdit(a, b);
}

export type PosPerson = { id: string; name: string; employeeNumber: string };

/** «0081893» y «81893» son el mismo número; «DEMO-100» no es ninguno. */
export function mismoNumero(left: string, right: string): boolean {
  const limpio = (value: string) => (/^\d+$/.test(value.trim()) ? value.trim().replace(/^0+(?=\d)/, "") : null);
  const a = limpio(left);
  return a !== null && a === limpio(right);
}

export type PosMatch = {
  matched: Array<{ row: PosCapture; user: PosPerson }>;
  unmatched: string[];
  ambiguous: Array<{ name: string; candidates: string[] }>;
};

/**
 * Empareja comparando CUALQUIER parte del nombre contra cualquier parte de la
 * suya: basta con que coincida una.
 *
 * Antes solo se miraba el apellido, y eso deja fuera el caso mas comun de
 * error: que el lector estropee el apellido pero acierte el nombre de pila.
 * Con «POPCOCA, WAIRA ZITTAL», el apellido venia mal y «WAIRA» estaba ahi al
 * lado, intacto.
 *
 * ⚠️ La red de seguridad es la que hace esto seguro: si alguna parte del
 * nombre encaja con DOS personas, no se elige ninguna y se reporta ambiguo.
 * Colgarle la venta del día a quien no es le mueve el alcance y la comisión a
 * dos personas a la vez, y nadie lo nota hasta el recibo.
 */
export function matchPosRows(rows: PosCapture[], people: PosPerson[]): PosMatch {
  const matched: PosMatch["matched"] = [];
  const unmatched: string[] = [];
  const ambiguous: PosMatch["ambiguous"] = [];

  for (const row of rows) {
    // «CASTRO, JAZMIN» → todas sus partes, la coma es solo separador.
    const partes = normalize(row.name)
      .split(/[\s,]+/)
      .map((parte) => parte.trim())
      .filter(Boolean);

    let candidates = people.filter((person) =>
      normalize(person.name)
        .split(/\s+/)
        .some((token) => partes.some((parte) => sameSurname(token, parte)))
    );

    /*
     * ⚠️ **El ID del POS CONFIRMA, no decide.**
     *
     * El informe de Xstore imprime un ID de empleado, y si es el mismo número
     * que Clarvex tiene dado de alta, desempata entre dos personas con el mismo
     * apellido. Pero no está confirmado que lo sea: si los dos sistemas
     * numeran distinto, un ID suelto podría coincidir con el número de OTRA
     * persona. Por eso solo cuenta junto al nombre:
     *
     * - el nombre encaja con varias y el ID con una de ellas: es esa;
     * - el nombre encaja con una y el ID con otra: se contradicen, ambiguo;
     * - el nombre no encaja con nadie: el ID solo no basta, sin emparejar.
     */
    const porId = row.posId ? people.filter((person) => mismoNumero(person.employeeNumber, row.posId ?? "")) : [];
    if (porId.length === 1 && candidates.length > 0) {
      const elegido = porId[0];
      candidates = candidates.some((person) => person.id === elegido.id) ? [elegido] : [...candidates, elegido];
    }

    // Una coincidencia aislada (p. ej. solo el nombre de pila) no basta para
    // descontar dinero. Gerencia puede elegir a esa misma persona al revisar.
    if (row.dailySales < 0 && candidates.length !== 1) {
      unmatched.push(row.name);
      continue;
    }
    if (row.dailySales < 0) {
      const tokens = normalize(candidates[0].name).split(/\s+/);
      const surname = partes[0];
      const surnameIndex = tokens.findIndex(token => sameSurname(token, surname));
      const otherTokens = tokens.filter((_, index) => index !== surnameIndex);
      const givenNameMatches = partes.slice(1).some(part => otherTokens.some(token => sameSurname(token, part)));
      if (surnameIndex < 0 || !givenNameMatches) {
        unmatched.push(row.name);
        continue;
      }
    }
    if (candidates.length === 1) matched.push({ row, user: candidates[0] });
    else if (candidates.length === 0) unmatched.push(row.name);
    else ambiguous.push({ name: row.name, candidates: candidates.map((person) => person.name) });
  }

  return { matched, unmatched, ambiguous };
}
