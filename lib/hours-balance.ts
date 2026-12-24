import { CUTOFF_MINUTES, TOLERANCE_MINUTES, toMinutes } from "@/lib/attendance";
import type { AttendanceStatus } from "@/lib/attendance";

/**
 * Banco de horas: cuántas horas se le deben a alguien (o cuántas debe).
 *
 *   saldo = (entrada_esperada − entrada_real) + (salida_real − salida_esperada)
 *
 * Con el horario estándar de 10:30 a 21:00:
 *
 *   Entra 8:00,  sale 21:00 →  +2:30  (se le deben 2½ h)
 *   Entra 10:30, sale 19:00 →  −2:00  (debe 2 h)
 *   Entra 11:00, sale 21:00 →  −0:30  (pidió entrar tarde: resta)
 *   Entra 10:30, sale 22:00 →  +1:00  (se quedó más: suma)
 *
 * Positivo = a favor del colaborador (la tienda le debe horas).
 *
 * ⚠️ DENTRO DE LA TOLERANCIA EL SALDO NO SE MUEVE. Llegar 10:36 no es "deber 6
 * minutos": es llegar a tiempo, y así lo clasifica el resto de la app. El banco
 * de horas es para jornadas que de verdad cambiaron (pidió entrar a las 11, se
 * fue a las 19:00, entró a las 8:00), no para el ruido de marcar unos minutos
 * antes o después. Contarlo generaba saldos negativos por gente puntual.
 *
 * Cuando SÍ se sale de la tolerancia se cuenta la desviación COMPLETA: quien
 * entra a las 11:00 debe 30 minutos, no 16.
 *
 * ⚠️ ENTRADAS ADELANTADAS: la entrada estándar es 10:30, pero a veces se abre
 * antes a una hora cerrada (7, 8, 9, 10). La tolerancia también aplica ahí:
 * llegar 8:11 cuenta como haber entrado a las 8:00, así que el crédito es +2:30
 * (10:30 − 8:00), no +2:19. Se redondea la llegada temprana a su hora en punto
 * cuando cae dentro de la tolerancia después de ella. La entrada TARDE (después
 * de 10:30) no se redondea: eso es un descuento real.
 *
 * Cada parte se cuenta SOLO si se capturó. Si no marcó salida, no se le castiga
 * con un saldo negativo enorme — igual que en el Excel, que exige ISNUMBER().
 */

export const DEFAULT_ENTRY = "10:30";
export const DEFAULT_EXIT = "21:00";

// Las entradas y salidas se piden a horas cerradas (7:00, 8:00, 10:30…). El banco
// redondea la marca a esa cuadrícula de 30 min cuando cae dentro de tolerancia,
// SIEMPRE a favor del colaborador: la entrada baja a su hora en punto, la salida
// sube a la suya. Así llegar 8:01 cuenta como 8:00 y salir 10:29 como 10:30.
const GRID_MINUTES = 30;

/** Baja la marca a la hora en punto anterior si cae dentro de la tolerancia. */
function snapDownToGrid(minutes: number): number {
  const pastBoundary = minutes % GRID_MINUTES;
  return pastBoundary <= TOLERANCE_MINUTES ? minutes - pastBoundary : minutes;
}

/** Sube la marca a la hora en punto siguiente si cae dentro de la tolerancia. */
function snapUpToGrid(minutes: number): number {
  const toNextBoundary = (GRID_MINUTES - (minutes % GRID_MINUTES)) % GRID_MINUTES;
  return toNextBoundary <= TOLERANCE_MINUTES ? minutes + toNextBoundary : minutes;
}

/** Desviaciones de minutos sueltos no mueven el banco de horas. */
function beyondTolerance(deviation: number): number {
  return Math.abs(deviation) <= TOLERANCE_MINUTES ? 0 : deviation;
}

/**
 * Crédito de la ENTRADA al banco de horas.
 * Positivo = entró antes del estándar (suma). Negativo = entró tarde con permiso.
 */
function entryCredit(expectedEntry: number, arrived: number, status: AttendanceStatus): number {
  // Dentro de la tolerancia del estándar: no mueve el banco.
  if (Math.abs(expectedEntry - arrived) <= TOLERANCE_MINUTES) return 0;
  // Entrada adelantada: se redondea a su hora en punto (8:11 → 8:00) si llegó
  // dentro de la tolerancia después de ella. Así el crédito es completo.
  if (arrived < expectedEntry) return expectedEntry - snapDownToGrid(arrived);
  // ⚠️ Entrada TARDE: un RETARDO no descuenta del banco de horas. Ya se penaliza
  // como retardo aparte (reporte mensual); descontarle horas además sería
  // castigarlo dos veces.
  //
  // EXCUSED: entrada tarde CON PERMISO. No es retardo, se acordó cambiar la
  // jornada, así que sí se descuenta.
  if (status === "EXCUSED") return expectedEntry - arrived;

  // INVENTORY (conteo): día laborable y usa las mismas bandas que un día normal.
  // Hasta el corte es RETARDO y no toca el banco; pasado el corte se entiende
  // como jornada acordada y sí descuenta.
  //   Entró 10:47 (17 min) → retardo, banco +0:00
  //   Entró 13:00 (150 min) → sin falta, banco −2:30
  // La frontera es la misma que usa `countsAsLate` en lib/attendance.ts.
  if (status === "INVENTORY") {
    return arrived - expectedEntry >= CUTOFF_MINUTES ? expectedEntry - arrived : 0;
  }

  return 0;
}

/** Desde cuánto por encima de la jornada normal cuenta el turno como jornada larga. */
const LONG_SHIFT_EXTRA_MINUTES = 60;

/**
 * Horas extra que YA venían en el horario.
 *
 * El resto del saldo se mide contra el horario del día, así que a quien se le
 * programa de 9:30 a 22:00 (apertura y cierre, 12½ h) y lo cumple no se le
 * sumaba nada: trabajaba dos horas de más y el banco decía 0.
 *
 * El turno CORTO programado sí resta desde el 19 de diciembre de 2026: ver
 * `shortShiftDebit`.
 * ⚠️ Menos de una hora no cuenta: el 24 de diciembre es de 9:00 a 20:00 y esa
 * media hora no se acredita. Decidido por gerencia el 15 de diciembre de 2026.
 *
 * Exige las dos marcas. Irse antes o entrar tarde con permiso se resta aparte,
 * contra el mismo horario largo, así que la cuenta cierra sola.
 */
function longShiftCredit(
  expectedEntry: number,
  expectedExit: number,
  arrived: number | null,
  left: number | null
): number {
  if (arrived === null || left === null) return 0;
  const normal = toMinutes(DEFAULT_EXIT)! - toMinutes(DEFAULT_ENTRY)!;
  const extra = expectedExit - expectedEntry - normal;
  return extra >= LONG_SHIFT_EXTRA_MINUTES ? extra : 0;
}

/**
 * Días de horario extraordinario: la tienda abre menos o cierra, así que su turno
 * corto no cuenta como horas debidas. "MM-DD".
 */
const EXTRAORDINARY_DAYS = new Set(["12-24", "12-25", "12-31", "01-01"]);

/**
 * Personas de MEDIO TURNO: su jornada es la de su horario y no se mide contra
 * las 10½ h. Por id de usuario porque es lo que tienen todos los que calculan el
 * saldo. Para agregar a alguien: su id de la tabla User.
 *
 *   Sophia Corona (135611), TH San Agustín: de 12:00 a 21:00. Adrián, 19 dic 2026.
 */
export const MEDIO_TURNO = new Set<string>(["9defa0d8-9320-443e-8d12-cba66bb9c3ef"]);

/**
 * Cierres de 12:00 a 22:00 del 21 al 23 de diciembre de 2026. La tienda recorrió la
 * entrada a las 12 porque esos días no se iba a pagar Uber: la media hora que falta
 * la decidió la tienda, no la persona, así que no se descuenta. Adrián, 23 dic 2026.
 * ⚠️ Solo ese turno y esos días: cualquier otro turno corto sí descuenta.
 */
const CIERRE_SIN_UBER = { entrada: "12:00", salida: "22:00", dias: new Set(["2026-12-21", "2026-12-22", "2026-12-23"]) };

function dayKey(date: Date | string | null | undefined): string | null {
  if (!date) return null;
  const iso = typeof date === "string" ? date : date.toISOString();
  return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null;
}

/**
 * Horas que FALTAN para la jornada mínima.
 *
 * La jornada mínima es la estándar, de 10:30 a 21:00 (10½ h). A quien se le
 * programa menos --entrar a la 1:00 y salir a las 21:00-- se le descuenta la
 * diferencia aunque cumpla su horario: −2:30 en ese ejemplo. Lo pidió Adrián el
 * 19 de diciembre de 2026 por un caso real de Itzel. Antes el banco solo medía
 * contra el horario del día y un turno corto quedaba en 0.
 *
 * ⚠️ Es la cara inversa de `longShiftCredit`, y como ella exige las dos marcas:
 * irse antes o entrar tarde con permiso ya se cuentan aparte contra el mismo
 * horario, así que nada se descuenta dos veces.
 * ⚠️ Tampoco a quien es de medio turno (`MEDIO_TURNO`).
 * ⚠️ No aplica el 24, 25 y 31 de diciembre ni el 1 de enero: son horarios
 * extraordinarios decididos por la tienda.
 * ⚠️ Ni a los cierres de 12:00 a 22:00 del 21 al 23 de diciembre (`CIERRE_SIN_UBER`).
 */
function shortShiftDebit(
  expectedEntry: number,
  expectedExit: number,
  arrived: number | null,
  left: number | null,
  date: Date | string | null | undefined,
  userId: string | null | undefined
): number {
  if (arrived === null || left === null) return 0;
  if (userId && MEDIO_TURNO.has(userId)) return 0;
  const day = dayKey(date);
  if (day && EXTRAORDINARY_DAYS.has(day.slice(5))) return 0;
  if (
    day && CIERRE_SIN_UBER.dias.has(day) &&
    expectedEntry === toMinutes(CIERRE_SIN_UBER.entrada) && expectedExit === toMinutes(CIERRE_SIN_UBER.salida)
  ) return 0;
  const normal = toMinutes(DEFAULT_EXIT)! - toMinutes(DEFAULT_ENTRY)!;
  const scheduled = expectedExit - expectedEntry;
  return scheduled > 0 && scheduled < normal ? scheduled - normal : 0;
}

/** Días en los que no se esperaba a la persona: no generan saldo.
 *  El CONTEO (INVENTORY) NO está aquí: es día laborable y sí mueve el banco de
 *  horas (entró tarde → descuenta; entró temprano / se quedó → suma). */
function offDay(status: AttendanceStatus): boolean {
  return status === "VACATION" || status === "PAID_DAY" || status === "ABSENT";
}

export type DayBalanceInput = {
  status: AttendanceStatus;
  expectedEntry?: string | null;
  expectedExit?: string | null;
  arrivedAt: string | null;
  leftAt: string | null;
  /** Día de la jornada ("YYYY-MM-DD" o la fecha guardada). Decide los días de
   *  horario extraordinario; sin él se aplica la jornada mínima siempre. */
  date?: Date | string | null;
  /** Quién trabajó. Deja fuera de la jornada mínima a quien es de medio turno. */
  userId?: string | null;
};

/** Saldo del día EN MINUTOS. Positivo = a favor del colaborador. */
export function dayBalanceMinutes(input: DayBalanceInput): number {
  // Vino a trabajar (o a un curso) en su DÍA DE DESCANSO: todo lo que estuvo es
  // EXTRA, porque ese día no contaba. Se le acredita lo que estuvo presente
  // (entrada → salida). Requiere ambas marcas: con solo la entrada no se sabe
  // cuánto se quedó. Si no marcó nada, su descanso sigue en 0.
  if (input.status === "REST") {
    const arrived = toMinutes(input.arrivedAt);
    const left = toMinutes(input.leftAt);
    if (arrived === null || left === null || left <= arrived) return 0;
    // Se redondea a la hora en punto del curso/turno (8:01 → 8:00, 10:29 → 10:30):
    // la tolerancia también aplica aquí, así que estar del curso de 8 a 10:30 son
    // 2:30 aunque haya marcado 8:01.
    return snapUpToGrid(left) - snapDownToGrid(arrived);
  }

  // Vacaciones, falta o pago de día: no hay jornada que comparar.
  if (offDay(input.status)) return 0;

  const expectedEntry = toMinutes(input.expectedEntry ?? DEFAULT_ENTRY) ?? toMinutes(DEFAULT_ENTRY)!;
  const expectedExit = toMinutes(input.expectedExit ?? DEFAULT_EXIT) ?? toMinutes(DEFAULT_EXIT)!;
  const arrived = toMinutes(input.arrivedAt);
  const left = toMinutes(input.leftAt);

  let balance = 0;
  if (arrived !== null) balance += entryCredit(expectedEntry, arrived, input.status); // antes = suma; tarde = resta solo con permiso
  if (left !== null) balance += beyondTolerance(left - expectedExit);   // se queda = suma, se va = resta
  balance += longShiftCredit(expectedEntry, expectedExit, arrived, left); // jornada larga programada
  balance += shortShiftDebit(expectedEntry, expectedExit, arrived, left, input.date, input.userId); // jornada corta programada
  return balance;
}

/** Suma de saldos, en minutos. */
export function totalBalanceMinutes(days: DayBalanceInput[]): number {
  return days.reduce((total, day) => total + dayBalanceMinutes(day), 0);
}

export type BalancePart = { part: "entry" | "exit" | "rest" | "shift" | "short"; minutes: number };

/**
 * El saldo del día, desglosado por MOTIVO (entrada, salida, descanso trabajado).
 * La suma de los `minutes` es exactamente `dayBalanceMinutes`: sirve para explicar
 * en pantalla POR QUÉ se movió el banco ("entró tarde: −2:30", "salió antes: −2:00").
 */
export function dayBalanceParts(input: DayBalanceInput): BalancePart[] {
  if (input.status === "REST") {
    const arrived = toMinutes(input.arrivedAt);
    const left = toMinutes(input.leftAt);
    if (arrived === null || left === null || left <= arrived) return [];
    return [{ part: "rest", minutes: snapUpToGrid(left) - snapDownToGrid(arrived) }];
  }
  if (offDay(input.status)) return [];

  const expectedEntry = toMinutes(input.expectedEntry ?? DEFAULT_ENTRY) ?? toMinutes(DEFAULT_ENTRY)!;
  const expectedExit = toMinutes(input.expectedExit ?? DEFAULT_EXIT) ?? toMinutes(DEFAULT_EXIT)!;
  const arrived = toMinutes(input.arrivedAt);
  const left = toMinutes(input.leftAt);

  const parts: BalancePart[] = [];
  if (arrived !== null) {
    const minutes = entryCredit(expectedEntry, arrived, input.status);
    if (minutes !== 0) parts.push({ part: "entry", minutes });
  }
  if (left !== null) {
    const minutes = beyondTolerance(left - expectedExit);
    if (minutes !== 0) parts.push({ part: "exit", minutes });
  }
  const extra = longShiftCredit(expectedEntry, expectedExit, arrived, left);
  if (extra !== 0) parts.push({ part: "shift", minutes: extra });
  const short = shortShiftDebit(expectedEntry, expectedExit, arrived, left, input.date, input.userId);
  if (short !== 0) parts.push({ part: "short", minutes: short });
  return parts;
}

/**
 * Minutos → "+2:30" / "−0:45" / "+0:00".
 * Mismo formato que la hoja CONTROL HORAS, para que se puedan comparar de un
 * vistazo mientras conviven el Excel y la app.
 */
export function formatBalance(minutes: number): string {
  const sign = minutes < 0 ? "−" : "+";
  const absolute = Math.abs(minutes);
  const hours = Math.floor(absolute / 60);
  const rest = absolute % 60;
  return `${sign}${hours}:${String(rest).padStart(2, "0")}`;
}
