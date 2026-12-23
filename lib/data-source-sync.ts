import { hasIndividualCapture } from "@/lib/sales-capture";
import { sinMetaPorId } from "@/lib/meta-personal";
import type { DataSource } from "@/lib/prisma-client";
import { encodeSyncLogMessage, getNextSyncAt, serializeDataSource, type AttendanceSyncMetrics, type DiscountSyncMetrics, type KpiSyncMetrics, type ScheduleSyncMetrics } from "@/lib/data-source";
import { downloadExcelWorkbook, summarizeWorkbook } from "@/lib/excel-proxy";
import { buildUserByEmployeeNumber } from "@/lib/employee-match";
import { isGuessRdvWorkbook, parseGuessCaptura, parseGuessTabulador } from "@/lib/guess-rdv";
import { isGuessStore } from "@/lib/guess-scheme";
import { rulesDiffer, tabuladorToRules } from "@/lib/guess-tabulador-sync";
import { parseKpiWorkbook } from "@/lib/kpi-parser";
import { parsePosDiscountWorkbook } from "@/lib/pos-discount-parser";
import { prisma } from "@/lib/prisma";
import { domingoDe, semanaPorNumero } from "@/lib/calendario-retail";
import { retailMonthBoundsFor } from "@/lib/report-deadlines";
import { parseScheduleWorkbook } from "@/lib/schedule-parser";
import { reconcileAbsences } from "@/lib/attendance-reconcile";
import { reconcileShiftSwaps } from "@/lib/shift-swap-reconcile";
import { importAttendance } from "@/lib/attendance-sync";
import { findStaleRecordIds, findStaleScheduleIds, scheduleScopeDates, syncScopeDates } from "@/lib/schedule-sync-diff";
import { syncLog } from "@/lib/sync-log";

const SCHEDULE_BATCH_SIZE = 25;
const SCHEDULE_IMPORT_TIMEOUT_MS = 4 * 60 * 1000;
const KPI_BATCH_SIZE = 25;
const KPI_IMPORT_TIMEOUT_MS = 4 * 60 * 1000;
const DISCOUNT_BATCH_SIZE = 25;

export type SyncOutcome =
  | {
      ok: true;
      message: string;
      workbook: ReturnType<typeof summarizeWorkbook>;
      scheduleMetrics?: ScheduleSyncMetrics;
      kpiMetrics?: KpiSyncMetrics;
      discountMetrics?: DiscountSyncMetrics;
      attendanceMetrics?: AttendanceSyncMetrics;
      dataSource: ReturnType<typeof serializeDataSource>;
    }
  | { ok: false; error: string };

/**
 * Ejecuta la sincronización de una fuente (mismo proceso que "Sincronizar ahora").
 * Crea/actualiza el SyncLog y el estado de la fuente. Nunca lanza: siempre devuelve
 * un resultado discriminado para que el llamador pueda continuar con otras fuentes.
 */
export async function syncDataSource(source: DataSource): Promise<SyncOutcome> {
  if (!source.url) {
    return { ok: false, error: "La fuente no tiene URL configurada." };
  }

  const log = await prisma.syncLog.create({
    data: {
      dataSourceId: source.id,
      status: "RUNNING",
      message: encodeSyncLogMessage("Sincronizacion en curso."),
      recordsProcessed: 0
    }
  });

  try {
    const excelWorkbook = await downloadExcelWorkbook(source.url);
    const workbook = summarizeWorkbook(excelWorkbook);
    const scheduleMetrics = source.type === "HORARIOS"
      ? await importSchedules(excelWorkbook, source.storeId)
      : undefined;
    const kpiMetrics = source.type === "KPIS"
      ? await importKpis(excelWorkbook, source.storeId)
      : undefined;
    const discountMetrics = source.type === "DESCUENTOS_POS"
      ? await importDiscounts(excelWorkbook, source.storeId)
      : undefined;
    const attendanceMetrics = source.type === "ASISTENCIA"
      ? await importAttendance(excelWorkbook, source.storeId)
      : undefined;
    const syncMetrics = scheduleMetrics ?? kpiMetrics ?? discountMetrics ?? attendanceMetrics;
    const completedAt = new Date();
    const nextSyncAt = getNextSyncAt(source.frequency, completedAt);
    const successMessage = scheduleMetrics
      ? `Horarios sincronizados: ${scheduleMetrics.recordsCreated} creados, ${scheduleMetrics.recordsUpdated} actualizados, ${scheduleMetrics.errors.length} errores.`
      : kpiMetrics
        ? `${kpiMetrics.recordsCreated + kpiMetrics.recordsUpdated} registros sincronizados`
        : discountMetrics
          ? `Descuentos sincronizados: ${discountMetrics.recordsUpdated} registros, ${discountMetrics.weekNumbers.length} semanas.`
          : attendanceMetrics
            ? attendanceMetrics.errors.length > 0
              ? `Asistencia NO guardada: ${attendanceMetrics.errors[0]}`
              : `Asistencia del ${attendanceMetrics.sheetDate}: ${attendanceMetrics.recordsCreated} creados, ${attendanceMetrics.recordsUpdated} actualizados, ${attendanceMetrics.recordsPending} por llegar.`
            : "Sincronizacion completada";
    const recordsProcessed = kpiMetrics
      ? kpiMetrics.recordsCreated + kpiMetrics.recordsUpdated
      : scheduleMetrics
        ? scheduleMetrics.recordsProcessed
        : discountMetrics
          ? discountMetrics.recordsProcessed
          : attendanceMetrics
            ? attendanceMetrics.recordsProcessed
            : workbook.recordsProcessed;
    await prisma.syncLog.update({
      where: { id: log.id },
      data: {
        status: "SUCCESS",
        message: encodeSyncLogMessage(
          successMessage,
          kpiMetrics ? workbook.sheets.filter((sheet) => sheet.name.trim().toLocaleUpperCase("es-MX") === kpiMetrics.sheetUsed.toLocaleUpperCase("es-MX")) : workbook.sheets,
          syncMetrics
        ),
        recordsProcessed
      }
    });
    const updated = await prisma.dataSource.update({
      where: { id: source.id },
      data: { status: "CONNECTED", lastSyncAt: completedAt, nextSyncAt },
      include: { syncLogs: { orderBy: { createdAt: "desc" }, take: 1 } }
    });

    return {
      ok: true,
      message: successMessage,
      workbook,
      scheduleMetrics,
      kpiMetrics,
      discountMetrics,
      attendanceMetrics,
      dataSource: serializeDataSource(updated)
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "No se pudo completar la sincronizacion.";
    console.error("[SYNC] Error durante sincronizacion de tipo", source.type, ":", errorMessage);
    if (error instanceof Error && error.stack) {
      console.error("[SYNC] Stack trace:", error.stack);
    }
    await Promise.allSettled([
      prisma.syncLog.update({
        where: { id: log.id },
        data: { status: "ERROR", message: encodeSyncLogMessage(errorMessage), recordsProcessed: 0 }
      }),
      prisma.dataSource.update({ where: { id: source.id }, data: { status: "ERROR" } })
    ]);
    return { ok: false, error: errorMessage };
  }
}

/**
 * Aplica el tabulador de comisiones que el RDV trae dentro.
 *
 * El RDV de cada tienda trae el tabulador de SU zona, así que tomarlo de ahí
 * hace imposible el error que costaba dinero: capturar a mano la tabla de otra
 * zona y no enterarse hasta que alguien reclama su pago.
 *
 * Nunca lanza: un tabulador con un formato inesperado no puede tumbar la
 * importación de los KPIs, que es lo que la tienda necesita cada día.
 *
 * Devuelve una línea para el Centro de Datos solo cuando algo cambió; el resto
 * de las veces calla, porque esto corre cada hora.
 */
async function applyGuessTabulador(
  workbook: Parameters<typeof parseGuessTabulador>[0],
  storeId: string
): Promise<string[]> {
  try {
    const store = await prisma.store.findUnique({ where: { id: storeId }, select: { name: true } });
    // El esquema es exclusivo de GUESS: aplicarlo a otra marca le cambiaría el
    // modelo de pago. Mismo candado que la ruta de captura manual.
    if (!store || !isGuessStore(store.name)) return [];

    const tabulador = parseGuessTabulador(workbook);
    if (!tabulador) return [];

    const existing = await prisma.commissionRule.findMany({
      where: { storeId, active: true },
      select: { role: true, minAchievement: true, payoutType: true, commissionPercent: true, fixedAmount: true, fixedAmountHigh: true }
    });
    const snapshot = existing.map((rule) => ({
      role: rule.role,
      minAchievement: Number(rule.minAchievement),
      payoutType: rule.payoutType,
      commissionPercent: Number(rule.commissionPercent),
      fixedAmount: rule.fixedAmount === null ? null : Number(rule.fixedAmount),
      fixedAmountHigh: rule.fixedAmountHigh === null ? null : Number(rule.fixedAmountHigh)
    }));

    const rows = tabuladorToRules(tabulador, storeId, snapshot);
    if (!rows) {
      syncLog("[SYNC] El tabulador del RDV no viene completo; se conserva el esquema actual.");
      return [];
    }
    if (!rulesDiffer(rows, snapshot)) return [];

    await prisma.$transaction(async (tx) => {
      // Las reglas anteriores se DESACTIVAN, no se borran: si más adelante hay
      // que auditar una comisión pagada con el esquema viejo, la fila sigue ahí.
      await tx.commissionRule.updateMany({ where: { storeId, active: true }, data: { active: false } });
      await tx.commissionRule.createMany({ data: rows });
      if (tabulador.tier) await tx.store.update({ where: { id: storeId }, data: { commissionTier: tabulador.tier } });
    });

    const zone = tabulador.tier ? ` (zona ${tabulador.tier})` : "";
    syncLog("[SYNC] Tabulador de comisiones actualizado desde el RDV", zone, "para la tienda", storeId);
    return [`Comisiones: se actualizó el tabulador desde el RDV${zone} — ${rows.length} reglas.`];
  } catch (error) {
    syncLog("[SYNC] No se pudo aplicar el tabulador de GUESS:", error instanceof Error ? error.message : String(error));
    return [];
  }
}

async function importKpis(workbook: Parameters<typeof parseKpiWorkbook>[0], storeId: string): Promise<KpiSyncMetrics> {
  // Hay DOS formatos de RDV y se eligen por la forma del archivo, no por un
  // ajuste que alguien deba marcar al vincular la fuente: un formato mal
  // configurado a mano daría un error incomprensible meses después.
  //
  // El de GUESS se reconoce por sus hojas «Captura» y «Tabulador», que el RDV
  // histórico no tiene. Ante la duda manda el de siempre.
  const isGuess = isGuessRdvWorkbook(workbook);
  const parsed = isGuess ? parseGuessCaptura(workbook) : parseKpiWorkbook(workbook);
  logParsedKpiWeeks(parsed);
  const schemeIssues = isGuess ? await applyGuessTabulador(workbook, storeId) : [];
  const users = parsed.employeeNumbers.length > 0
    ? await prisma.user.findMany({
        where: { storeId, OR: [{ employeeNumber: { in: parsed.employeeNumbers } }, { employeeNumberAliases: { some: { employeeNumber: { in: parsed.employeeNumbers } } } }] },
        select: { id: true, employeeNumber: true, hasSalesTarget: true, employeeNumberAliases: { select: { employeeNumber: true } } }
      })
    : [];
  const withoutTarget = sinMetaPorId(users);
  const userByEmployee = buildUserByEmployeeNumber(users);
  const employeesNotFound = parsed.employeeNumbers.filter((employeeNumber) => !userByEmployee.has(employeeNumber));
  const matchedRecords = parsed.records.flatMap((record) => {
    const userId = userByEmployee.get(record.employeeNumber);
    const commissionMinimum = parsed.employeeCommissionMinimums[record.employeeNumber] ?? null;
    if (!userId) return [];
    const sinMeta = withoutTarget.has(userId);
    return [{ ...record, userId, dailyGoal: sinMeta ? 0 : record.dailyGoal, achievement: sinMeta ? 0 : record.achievement, ranking: 0, monthlySales: 0, monthlyGoal: 0, commissionMinimum }];
  });

  applyKpiRankings(matchedRecords);
  applyMonthlyTotals(matchedRecords, parsed.employeeTtlsGoals);

  for (const record of matchedRecords) {
    if (withoutTarget.has(record.userId)) {
      record.monthlyGoal = 0;
    }
  }

  const userIds = Array.from(new Set(matchedRecords.map((record) => record.userId)));
  const dates = Array.from(new Map(matchedRecords.map((record) => [record.date.toISOString(), record.date])).values());
  const existing = userIds.length > 0 && dates.length > 0
    ? await prisma.kpi.findMany({
        where: { storeId, userId: { in: userIds }, date: { in: dates } },
        select: { userId: true, date: true }
      })
    : [];
  const existingKeys = new Set(existing.map((kpi) => `${kpi.userId}:${kpi.date.toISOString()}`));
  let recordsCreated = 0;
  let recordsUpdated = 0;
  // El aviso del tabulador se lista junto a los errores de importación porque es
  // donde el Centro de Datos ya mira. No impide guardar los KPIs: informa de un
  // cambio en las comisiones, no de un fallo de la sincronización.
  const errors: string[] = [...schemeIssues];
  const importStartedAt = Date.now();

  for (let batchStart = 0; batchStart < matchedRecords.length; batchStart += KPI_BATCH_SIZE) {
    const batch = matchedRecords.slice(batchStart, batchStart + KPI_BATCH_SIZE);
    if (process.env.NODE_ENV !== "production") {
      syncLog("Procesando lote de KPIs", { lote: Math.floor(batchStart / KPI_BATCH_SIZE) + 1, registros: batch.length });
    }

    for (let index = 0; index < batch.length; index += 1) {
      const record = batch[index];
      if (Date.now() - importStartedAt >= KPI_IMPORT_TIMEOUT_MS) {
        const pendingRecords = matchedRecords.slice(batchStart + index);
        errors.push(...pendingRecords.map((pending) => (
          `Empleado ${pending.employeeNumber}, fecha ${pending.date.toISOString().slice(0, 10)}: tiempo maximo de importacion excedido.`
        )));
        // Importación abortada por tiempo: NO se borran metas obsoletas, porque la
        // hoja no se procesó completa y podríamos borrar lo que no toca.
        return buildKpiMetrics(parsed, users.length, matchedRecords.length, recordsCreated, recordsUpdated, 0, employeesNotFound, errors);
      }

      const key = `${record.userId}:${record.date.toISOString()}`;
      try {
        await prisma.kpi.upsert({
          where: { userId_date: { userId: record.userId, date: record.date } },
          update: {
            weekNumber: record.weekNumber,
            weekStart: record.weekStart,
            weekEnd: record.weekEnd,
            salesCapturedAt: hasIndividualCapture(record) ? new Date() : undefined,
            dailySales: record.dailySales,
            monthlySales: record.monthlySales,
            dailyGoal: record.dailyGoal,
            monthlyGoal: record.monthlyGoal,
            avgTicket: record.ept,
            upt: record.upt,
            conversion: record.conversion,
            traffic: record.traffic,
            pieces: record.pieces,
            transactions: record.transactions,
            orkestraSales: record.orkestraSales,
            orkestraTransactions: record.orkestraTransactions,
            orkestraPieces: record.orkestraPieces,
            ranking: record.ranking,
            commissionMinimum: record.commissionMinimum
          },
          create: {
            userId: record.userId,
            storeId,
            date: record.date,
            weekNumber: record.weekNumber,
            weekStart: record.weekStart,
            weekEnd: record.weekEnd,
            salesCapturedAt: hasIndividualCapture(record) ? new Date() : undefined,
            dailySales: record.dailySales,
            monthlySales: record.monthlySales,
            dailyGoal: record.dailyGoal,
            monthlyGoal: record.monthlyGoal,
            avgTicket: record.ept,
            upt: record.upt,
            conversion: record.conversion,
            traffic: record.traffic,
            pieces: record.pieces,
            transactions: record.transactions,
            orkestraSales: record.orkestraSales,
            orkestraTransactions: record.orkestraTransactions,
            orkestraPieces: record.orkestraPieces,
            ranking: record.ranking,
            commissionMinimum: record.commissionMinimum
          }
        });
        if (existingKeys.has(key)) recordsUpdated += 1;
        else {
          recordsCreated += 1;
          existingKeys.add(key);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Error desconocido";
        const rowError = `Empleado ${record.employeeNumber}, fecha ${record.date.toISOString().slice(0, 10)}: ${message}`;
        console.error("Error procesando KPI:", rowError);
        errors.push(rowError);
      }
    }
  }

  // El RDV es la fuente de verdad: si una meta estaba en la BD y ya NO está en la
  // hoja (se vació la casilla al reasignar el presupuesto a otra persona), hay que
  // BORRARLA. El upsert de arriba solo crea y actualiza, así que sin esto la meta
  // vieja sobrevivía y se seguía sumando al total de tienda —aparecían dos
  // personas con el mismo presupuesto—. Mismo arreglo que el sync de horarios.
  //
  // Alcance acotado a propósito: solo empleados presentes en el archivo y solo
  // fechas presentes en el archivo. Nunca se tocan otros meses ni gente fuera de
  // la hoja.
  const recordsDeleted = await deleteStaleKpis(storeId, users.map((user) => user.id), matchedRecords);
  await enableKpisIfStoreHasSales(storeId);
  await refreshCapturedDenominators(storeId);

  return buildKpiMetrics(parsed, users.length, matchedRecords.length, recordsCreated, recordsUpdated, recordsDeleted, employeesNotFound, errors);
}

/**
 * Mantiene al día el denominador de la tasa de ticket electrónico.
 *
 * Al capturar, `posTransactions` guarda cuántos tickets totales tenía esa
 * persona esa semana. Se guardaba UNA vez y ya nadie lo volvía a mirar, así que
 * si el RDV seguía creciendo —y crece: las tiendas capturan a media semana y
 * además completan días con retraso— la tasa se quedaba clavada contra un total
 * parcial. En TH SAN AGUSTIN una asesora salía al 100 % (11 de 11) cuando su
 * semana real llevaba 28 tickets: su tasa verdadera era 39 %.
 *
 * Ahora se recalcula en cada sincronización. No es «descongelar»: el
 * denominador sigue cubriendo SOLO las semanas capturadas —que es lo que evita
 * hundir la tasa del mes fingiendo ceros donde nadie midió—, pero dentro de esas
 * semanas refleja los tickets que el RDV tiene HOY. Cuando el archivo deja de
 * moverse, el número se queda quieto solo.
 *
 * Se puede sobrescribir sin miedo porque `posTransactions` NUNCA se teclea: la
 * pantalla de captura solo tiene un campo, el de tickets electrónicos.
 *
 * Nunca lanza: esto es un ajuste sobre datos ya importados, y fallar aquí no
 * puede tumbar una sincronización que ya salió bien.
 */
async function refreshCapturedDenominators(storeId: string): Promise<void> {
  try {
    // Las anclas: la captura vive en la PRIMERA fila de cada semana, no repetida
    // en los siete días (repetirla multiplicaría por siete al sumar).
    const anchors = await prisma.kpi.findMany({
      where: { storeId, crmTransactions: { not: null } },
      select: { id: true, userId: true, date: true, posTransactions: true }
    });
    if (anchors.length === 0) return;

    // La semana es su domingo: el número se repite cada año.
    const semanaDe = (date: Date) => domingoDe(date).toISOString();
    const primera = anchors.reduce((min, anchor) => (anchor.date < min ? anchor.date : min), anchors[0].date);
    const rows = await prisma.kpi.findMany({
      where: { storeId, date: { gte: domingoDe(primera) } },
      select: { userId: true, date: true, transactions: true }
    });

    const totals = new Map<string, number>();
    for (const row of rows) {
      const key = `${row.userId}:${semanaDe(row.date)}`;
      totals.set(key, (totals.get(key) ?? 0) + row.transactions);
    }

    for (const anchor of anchors) {
      const live = totals.get(`${anchor.userId}:${semanaDe(anchor.date)}`) ?? 0;
      if (anchor.posTransactions === live) continue;
      await prisma.kpi.update({ where: { id: anchor.id }, data: { posTransactions: live } });
      syncLog("[SYNC] Denominador de ticket electronico actualizado:", anchor.posTransactions, "->", live);
    }
  } catch (error) {
    syncLog("[SYNC] No se pudieron refrescar los denominadores:", error instanceof Error ? error.message : String(error));
  }
}

/**
 * Enciende la sección de KPIs de la tienda en cuanto su RDV trae ventas.
 *
 * `Store.kpisEnabled` se apagó para que las tiendas cuyo RDV todavía no se leía
 * no vieran una pantalla de ceros: un cero no se lee como «aún no hay datos»,
 * se lee como «vendimos cero». En cuanto el archivo trae ventas esa razón
 * desaparece, y dejarlo apagado obliga a acordarse de un UPDATE a mano justo el
 * día en que la tienda por fin tiene algo que mirar.
 *
 * Se exige venta > 0 y no solo filas importadas: un RDV recién estrenado trae el
 * mes entero con metas y sin una sola venta, que es exactamente la pantalla que
 * la bandera evita.
 *
 * **Solo enciende, nunca apaga.** Apagarlo es una decisión de una persona y no
 * le toca deshacerla a una sincronización automática.
 */
async function enableKpisIfStoreHasSales(storeId: string): Promise<void> {
  try {
    const store = await prisma.store.findUnique({ where: { id: storeId }, select: { kpisEnabled: true } });
    if (!store || store.kpisEnabled) return;
    const withSales = await prisma.kpi.count({ where: { storeId, dailySales: { gt: 0 } } });
    if (withSales === 0) return;
    await prisma.store.update({ where: { id: storeId }, data: { kpisEnabled: true } });
    syncLog("[SYNC] KPIs habilitados: el RDV de la tienda", storeId, "ya trae ventas.");
  } catch (error) {
    // Nunca puede tumbar una importación que ya salió bien: los KPIs están
    // guardados, y lo único en juego es que la sección tarde una sync más en
    // aparecer.
    syncLog("[SYNC] No se pudo habilitar la seccion de KPIs:", error instanceof Error ? error.message : String(error));
  }
}

async function deleteStaleKpis(
  storeId: string,
  scopeUserIds: string[],
  matchedRecords: Array<{ userId: string; date: Date }>
): Promise<number> {
  const scopeDates = syncScopeDates(matchedRecords);
  if (scopeUserIds.length === 0 || scopeDates.length === 0) return 0;

  const existing = await prisma.kpi.findMany({
    where: { storeId, userId: { in: scopeUserIds }, date: { in: scopeDates } },
    select: { id: true, userId: true, date: true }
  });
  const staleIds = findStaleRecordIds(existing, matchedRecords);
  if (staleIds.length === 0) return 0;

  await prisma.kpi.deleteMany({ where: { id: { in: staleIds } } });
  syncLog("[KPI-SYNC] Metas obsoletas eliminadas:", staleIds.length);
  return staleIds.length;
}

function logParsedKpiWeeks(parsed: ReturnType<typeof parseKpiWorkbook>) {
  const weeks = new Map<string, typeof parsed.records>();
  for (const record of parsed.records) {
    const key = `${record.weekNumber}:${record.weekStart.toISOString()}`;
    weeks.set(key, [...(weeks.get(key) ?? []), record]);
  }
  for (const week of parsed.weeksDetected) {
    const weekRecords = weeks.get(`${week.weekNumber}:${week.weekStart.toISOString()}`) ?? [];
    if (process.env.NODE_ENV !== "production") {
      syncLog("Semana RDV detectada", {
        weekNumber: week.weekNumber,
        weekStart: week.weekStart.toISOString().slice(0, 10),
        weekEnd: week.weekEnd.toISOString().slice(0, 10),
        fechasIncluidas: Array.from(new Set(weekRecords.map((record) => record.date.toISOString().slice(0, 10)))),
        ventaAcumulada: weekRecords.reduce((total, record) => total + record.dailySales, 0),
        metaAcumulada: weekRecords.reduce((total, record) => total + record.dailyGoal, 0)
      });
    }
  }
}

type MatchedKpiRecord = ReturnType<typeof parseKpiWorkbook>["records"][number] & {
  userId: string;
  ranking: number;
  monthlySales: number;
  monthlyGoal: number;
  commissionMinimum: number | null;
};

function applyKpiRankings(records: MatchedKpiRecord[]) {
  const byDate = new Map<string, MatchedKpiRecord[]>();
  for (const record of records) {
    const key = record.date.toISOString();
    byDate.set(key, [...(byDate.get(key) ?? []), record]);
  }
  for (const dailyRecords of Array.from(byDate.values())) {
    dailyRecords.sort((left, right) => right.achievement - left.achievement || right.dailySales - left.dailySales);
    dailyRecords.forEach((record, index) => { record.ranking = index + 1; });
  }
}

/**
 * Acumulados del mes **RETAIL**, no del natural.
 *
 * Agrupar por `YYYY-MM` metía el 1 de agosto de 2026 —que es julio retail— en
 * los dos meses a la vez. El TTLS del empleado sigue mandando sobre la meta
 * cuando la hoja lo trae: ya es el total del mes retail completo, incluidos los
 * días que el RDV todavía no ha cargado, y por eso no se sustituye por la suma
 * de lo que va llegando.
 */
function applyMonthlyTotals(records: MatchedKpiRecord[], employeeTtlsGoals: Record<string, number>) {
  const monthStarts = new Map<string, string>();
  const monthKey = (record: MatchedKpiRecord) => {
    const dateKey = record.date.toISOString().slice(0, 10);
    let start = monthStarts.get(dateKey);
    if (!start) {
      start = retailMonthBoundsFor(record.date).start.toISOString().slice(0, 10);
      monthStarts.set(dateKey, start);
    }
    return `${record.userId}:${start}`;
  };

  const totals = new Map<string, { sales: number; goal: number }>();
  for (const record of records) {
    const key = monthKey(record);
    const total = totals.get(key) ?? { sales: 0, goal: 0 };
    total.sales += record.dailySales;
    total.goal += record.dailyGoal;
    totals.set(key, total);
  }
  for (const record of records) {
    const total = totals.get(monthKey(record));
    record.monthlySales = total?.sales ?? 0;
    const ttlsGoal = employeeTtlsGoals[record.employeeNumber];
    record.monthlyGoal = ttlsGoal && ttlsGoal > 0 ? ttlsGoal : (total?.goal ?? 0);
  }
}

function buildKpiMetrics(
  parsed: ReturnType<typeof parseKpiWorkbook>,
  employeesProcessed: number,
  recordsProcessed: number,
  recordsCreated: number,
  recordsUpdated: number,
  recordsDeleted: number,
  employeesNotFound: string[],
  errors: string[]
): KpiSyncMetrics {
  // Nombre de cada número de empleado del RDV (para mostrar los no encontrados
  // con nombre, no solo el número).
  const nameByNumber = new Map<string, string>();
  for (const record of parsed.records) {
    if (record.employeeName && !nameByNumber.has(record.employeeNumber)) nameByNumber.set(record.employeeNumber, record.employeeName);
  }
  return {
    sheetUsed: parsed.sheetUsed,
    employeesNotFoundNamed: employeesNotFound.map((employeeNumber) => ({ employeeNumber, name: nameByNumber.get(employeeNumber) ?? "" })),
    weeksDetected: parsed.weeksDetected.map((week) => ({
      weekNumber: week.weekNumber,
      weekStart: week.weekStart.toISOString().slice(0, 10),
      weekEnd: week.weekEnd.toISOString().slice(0, 10)
    })),
    retailMonthLabel: parsed.retailMonthLabel,
    retailMonthStart: parsed.retailMonthStart.toISOString().slice(0, 10),
    retailMonthEnd: parsed.retailMonthEnd.toISOString().slice(0, 10),
    employeeOrder: parsed.employeeNumbers,
    collaboratorsDetected: parsed.employeeNumbers.length,
    employeesProcessed,
    rowsRead: parsed.rowsRead,
    recordsProcessed,
    recordsCreated,
    recordsUpdated,
    recordsDeleted,
    employeesNotFound,
    errors,
    crmTransactionsProcessed: parsed.crmTransactionsTotal,
    totalSalesImported: parsed.totalSalesImported,
    totalGoalImported: parsed.totalGoalImported,
    ignoredRows: parsed.ignoredRows,
    ttlsTraffic: parsed.ttlsTraffic,
    ttlsMeta: parsed.ttlsMeta,
    ttlsSales: parsed.ttlsSales,
    ttlsTransactions: parsed.ttlsTransactions,
    ttlsPieces: parsed.ttlsPieces,
    ttlsCommissionMinimum: parsed.storeTtlsCommissionMinimum
  };
}

async function importSchedules(workbook: Parameters<typeof parseScheduleWorkbook>[0], storeId: string): Promise<ScheduleSyncMetrics> {
  syncLog("[SCHEDULE-SYNC] Hojas disponibles en el workbook:", workbook.SheetNames);
  let parsed: ReturnType<typeof parseScheduleWorkbook>;
  try {
    parsed = parseScheduleWorkbook(workbook);
  } catch (parseError) {
    const msg = parseError instanceof Error ? parseError.message : String(parseError);
    console.error("[SCHEDULE-SYNC] parseScheduleWorkbook lanzó excepción:", msg);
    if (parseError instanceof Error && parseError.stack) {
      console.error("[SCHEDULE-SYNC] Stack:", parseError.stack);
    }
    throw parseError;
  }
  syncLog("[SCHEDULE-SYNC] Semanas detectadas:", parsed.weeks.length, "| Empleados:", parsed.employeeNumbers.length, "| Registros:", parsed.records.length);
  if (parsed.weeks.length === 0) {
    throw new Error("No se detectaron bloques semanales validos en el archivo de horarios.");
  }
  const employeeNumbers = parsed.employeeNumbers;
  const users = employeeNumbers.length > 0
    ? await prisma.user.findMany({
        where: { storeId, OR: [{ employeeNumber: { in: employeeNumbers } }, { employeeNumberAliases: { some: { employeeNumber: { in: employeeNumbers } } } }] },
        select: { id: true, employeeNumber: true, employeeNumberAliases: { select: { employeeNumber: true } } }
      })
    : [];
  const userByEmployee = buildUserByEmployeeNumber(users);
  const employeesNotFound = employeeNumbers.filter((employeeNumber) => !userByEmployee.has(employeeNumber));
  const matchedRecords = parsed.records.flatMap((record) => {
    const userId = userByEmployee.get(record.employeeNumber);
    return userId ? [{ ...record, userId }] : [];
  });

  const userIds = Array.from(new Set(matchedRecords.map((record) => record.userId)));
  const dates = Array.from(new Map(matchedRecords.map((record) => [record.date.toISOString(), record.date])).values());
  const existing = userIds.length > 0 && dates.length > 0
    ? await prisma.schedule.findMany({
        where: { storeId, userId: { in: userIds }, date: { in: dates } },
        select: { userId: true, date: true }
      })
    : [];
  const existingKeys = new Set(existing.map((schedule) => `${schedule.userId}:${schedule.date.toISOString()}`));
  let recordsCreated = 0;
  let recordsUpdated = 0;
  const errors: string[] = [];
  const importStartedAt = Date.now();

  for (let batchStart = 0; batchStart < matchedRecords.length; batchStart += SCHEDULE_BATCH_SIZE) {
    const batch = matchedRecords.slice(batchStart, batchStart + SCHEDULE_BATCH_SIZE);
    if (process.env.NODE_ENV !== "production") {
      syncLog("Procesando lote de horarios", { lote: Math.floor(batchStart / SCHEDULE_BATCH_SIZE) + 1, registros: batch.length });
    }

    for (const record of batch) {
      if (Date.now() - importStartedAt >= SCHEDULE_IMPORT_TIMEOUT_MS) {
        const pendingRecords = matchedRecords.slice(batchStart + batch.indexOf(record));
        errors.push(...pendingRecords.map((pending) => (
          `Empleado ${pending.employeeNumber}, fecha ${pending.date.toISOString().slice(0, 10)}: tiempo maximo de importacion excedido.`
        )));
        // Importación abortada por tiempo: NO se borran turnos obsoletos, porque
        // la hoja no se procesó completa y podríamos borrar lo que no toca.
        return buildScheduleMetrics(parsed, users.length, matchedRecords.length, recordsCreated, recordsUpdated, 0, errors, employeesNotFound);
      }

      const existingKey = `${record.userId}:${record.date.toISOString()}`;
      const data = {
        storeId,
        day: record.day,
        status: record.status,
        statusRaw: record.statusRaw,
        startTime: record.startTime,
        endTime: record.endTime,
        weekStart: record.weekStart
      };

      try {
        await prisma.schedule.upsert({
          where: { userId_date: { userId: record.userId, date: record.date } },
          update: data,
          create: { ...data, userId: record.userId, date: record.date }
        });
        if (existingKeys.has(existingKey)) {
          recordsUpdated += 1;
        } else {
          recordsCreated += 1;
          existingKeys.add(existingKey);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Error desconocido";
        const rowError = `Empleado ${record.employeeNumber}, fecha ${record.date.toISOString().slice(0, 10)}: ${message}`;
        console.error("Error procesando horario:", rowError);
        errors.push(rowError);
      }
    }
  }

  // El archivo es la fuente de verdad: si un turno estaba en la BD y ya NO está
  // en la hoja (se vació la celda al reasignar el horario a otra persona), hay
  // que BORRARLO. El upsert de arriba solo crea y actualiza, así que sin esto el
  // turno viejo sobrevivía y aparecían dos personas laborando el mismo día.
  //
  // Alcance acotado a propósito: solo empleados presentes en el archivo y solo
  // fechas presentes en el archivo. Nunca se tocan otras semanas ni gente que no
  // venga en la hoja.
  const recordsDeleted = await deleteStaleSchedules(storeId, users.map((user) => user.id), matchedRecords);

  // Si un día pasó a no laborable, la FALTA que se hubiera registrado ese día ya
  // no lo es. Pasa cuando se concede un descanso y el archivo de Horarios se
  // actualiza después: la persona no vino (con permiso) y el cron la marcó falta.
  // Solo se corrigen días donde nadie marcó entrada (ver attendance-reconcile).
  const absencesFixed = await reconcileAbsences(storeId, scheduleScopeDates(matchedRecords));
  if (absencesFixed > 0) syncLog("[SCHEDULE-SYNC] Faltas corregidas por cambio de horario:", absencesFixed);

  // Intercambios de descanso aprobados que el Drive ya refleja: se marcan solos,
  // y el recordatorio a gerencia desaparece sin que nadie tenga que acordarse.
  const swapsDone = await reconcileShiftSwaps(storeId);
  if (swapsDone > 0) syncLog("[SCHEDULE-SYNC] Intercambios ya reflejados en el Drive:", swapsDone);

  return buildScheduleMetrics(parsed, users.length, matchedRecords.length, recordsCreated, recordsUpdated, recordsDeleted, errors, employeesNotFound);
}

async function deleteStaleSchedules(
  storeId: string,
  scopeUserIds: string[],
  matchedRecords: Array<{ userId: string; date: Date }>
): Promise<number> {
  const scopeDates = scheduleScopeDates(matchedRecords);
  if (scopeUserIds.length === 0 || scopeDates.length === 0) return 0;

  const existing = await prisma.schedule.findMany({
    where: { storeId, userId: { in: scopeUserIds }, date: { in: scopeDates } },
    select: { id: true, userId: true, date: true }
  });
  const staleIds = findStaleScheduleIds(existing, matchedRecords);
  if (staleIds.length === 0) return 0;

  await prisma.schedule.deleteMany({ where: { id: { in: staleIds } } });
  syncLog("[SCHEDULE-SYNC] Turnos obsoletos eliminados:", staleIds.length);
  return staleIds.length;
}

function buildScheduleMetrics(
  parsed: ReturnType<typeof parseScheduleWorkbook>,
  employeesFound: number,
  recordsProcessed: number,
  recordsCreated: number,
  recordsUpdated: number,
  recordsDeleted: number,
  errors: string[],
  employeesNotFound: string[]
): ScheduleSyncMetrics {
  return {
    weeksProcessed: parsed.weeks.length,
    employeesFound,
    recordsProcessed,
    recordsCreated,
    recordsUpdated,
    recordsDeleted,
    errors,
    employeesNotFound,
    unknownValues: parsed.unknownValues
  };
}

async function importDiscounts(workbook: Parameters<typeof parsePosDiscountWorkbook>[0], storeId: string): Promise<DiscountSyncMetrics> {
  const parsed = parsePosDiscountWorkbook(workbook);
  const errors: string[] = [];

  const users = parsed.employeeNumbers.length > 0
    ? await prisma.user.findMany({
        where: { storeId, OR: [{ employeeNumber: { in: parsed.employeeNumbers } }, { employeeNumberAliases: { some: { employeeNumber: { in: parsed.employeeNumbers } } } }] },
        select: { id: true, employeeNumber: true, employeeNumberAliases: { select: { employeeNumber: true } } }
      })
    : [];
  const userByEmployee = buildUserByEmployeeNumber(users);
  const employeesNotFound = parsed.employeeNumbers.filter((n) => !userByEmployee.has(n));

  // Group records by employee+week to get weekly totals
  type WeekKey = string;
  const byEmployeeWeek = new Map<WeekKey, typeof parsed.records[number]>();
  for (const record of parsed.records) {
    byEmployeeWeek.set(`${record.employeeNumber}:${record.weekNumber}`, record);
  }

  let recordsProcessed = 0;
  let recordsUpdated = 0;

  for (const [key, record] of Array.from(byEmployeeWeek)) {
    const userId = userByEmployee.get(record.employeeNumber);
    if (!userId) continue;
    recordsProcessed += 1;

    // Find all KPI records for this employee in this week, sorted by date ascending
    // El archivo solo trae el número; se toma la semana más cercana con ese número.
    const semana = semanaPorNumero(record.weekNumber, new Date());
    const weekKpis = !semana ? [] : await prisma.kpi.findMany({
      where: { storeId, userId, date: { gte: semana.inicio, lte: semana.fin } },
      orderBy: { date: "asc" },
      select: { id: true, date: true }
    });

    if (weekKpis.length === 0) {
      errors.push(`Empleado ${record.employeeNumber}, semana ${record.weekNumber}: no se encontraron registros KPI.`);
      continue;
    }

    try {
      // Anchor record (first day of week) receives the weekly totals
      const anchor = weekKpis[0];
      await prisma.kpi.update({
        where: { id: anchor.id },
        data: {
          grossSales: record.grossSales,
          discountAmount: record.discountAmount,
          discountMargin: record.discountMargin
        }
      });

      // All other records in the same week get null (totals live only on anchor)
      const restIds = weekKpis.slice(1).map((k) => k.id);
      if (restIds.length > 0) {
        await prisma.kpi.updateMany({
          where: { id: { in: restIds } },
          data: { grossSales: null, discountAmount: null, discountMargin: null }
        });
      }
      recordsUpdated += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Error desconocido";
      errors.push(`Empleado ${record.employeeNumber}, semana ${record.weekNumber}: ${message}`);
      if (process.env.NODE_ENV !== "production") {
        console.error(`Error procesando descuento [${key}]:`, message);
      }
    }
  }

  return {
    sheetsUsed: Object.keys(workbook).filter((name) => ["Margen DTO", "DESCUENTOS POS", "Descuentos", "Margen"].includes(name)),
    weekNumbers: parsed.weekNumbers,
    employeesFound: users.length,
    recordsProcessed,
    recordsUpdated,
    employeesNotFound,
    errors
  };
}

// Orden de sincronización: KPIs primero (los Descuentos POS se anclan a registros KPI existentes).
// Horarios ANTES que asistencia: la asistencia cruza contra el horario del día
// para no marcarle falta a quien descansaba.
const SYNC_TYPE_ORDER: Record<string, number> = { KPIS: 0, HORARIOS: 1, DESCUENTOS_POS: 2, ASISTENCIA: 3 };

/**
 * Sincroniza TODAS las fuentes auto-sincronizables (SharePoint/Excel; excluye MANUAL),
 * con KPIs primero. Nunca lanza: cada fuente se sincroniza de forma independiente.
 * Útil para refrescar datos justo antes de enviar notificaciones.
 */
export async function syncAllSources() {
  const sources = await prisma.dataSource.findMany({ where: { provider: { not: "MANUAL" } } });
  const ordered = [...sources].sort((a, b) => (SYNC_TYPE_ORDER[a.type] ?? 9) - (SYNC_TYPE_ORDER[b.type] ?? 9));

  let synced = 0;
  let failed = 0;
  const sourceResults: Array<{ id: string; type: string; name: string; ok: boolean; message?: string; error?: string }> = [];

  for (const source of ordered) {
    const outcome = await syncDataSource(source);
    if (outcome.ok) {
      synced += 1;
      sourceResults.push({ id: source.id, type: source.type, name: source.name, ok: true, message: outcome.message });
    } else {
      failed += 1;
      sourceResults.push({ id: source.id, type: source.type, name: source.name, ok: false, error: outcome.error });
    }
  }

  return { synced, failed, sources: sourceResults };
}
