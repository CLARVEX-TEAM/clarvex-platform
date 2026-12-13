import { Prisma } from "@/lib/prisma-client";
import { calculateFairQuota, podarPorcentajesCaducados, type FairQuotaPerson, type FairQuotaResult } from "@/lib/fair-quota";
import { aggregateKpis, aggregateStore, aggregateStoreTraffic, type KpiReportItem } from "@/lib/kpi-report";
import { recalculateMonths } from "@/lib/kpi-capture";
import { prisma } from "@/lib/prisma";
import { reconstructRdvWeek } from "@/lib/rdv-week";
import { participaEnCuota } from "@/lib/meta-personal";
import { PERSON_WHERE } from "@/lib/store-people";
import { weeklyPerformancePeriods } from "@/lib/weekly-performance-periods";
import { weeklyReportChanged } from "@/lib/weekly-performance-documents";
import {
  buildWeeklyCloseColumn,
  buildWeeklyCloseColumns,
  ordenDelEquipo,
  distributeWhatsappBudget,
  type WeeklyCloseColumn
} from "@/lib/weekly-close";
import { buildWorkingScheduleKeys } from "@/lib/working-days";

const DAY_MS = 86_400_000;
const TEAM_ROLES = ["GERENTE", "SUBGERENTE", "ASESOR"] as const;

export type WeeklyPeriod = {
  weekNumber: number;
  weekStart: string;
  weekEnd: string;
  dates: string[];
};

export type WeeklyPerformancePlan = {
  minimums: Record<string, number>;
  percentages?: Record<string, Record<string, number>>;
  upliftPercent: number;
  whatsappBudget: number;
  /** Presupuesto histórico usado por el RDS; se congela al crear el borrador. */
  reportWhatsappBudget?: number;
  /** Semana elegida para CJ; permite que RDS y cuota se seleccionen por separado. */
  quotaWeekStart?: string;
};

export type WeeklyPerformanceState = {
  store: { id: string; name: string };
  /** Semana que termina: de aquí salen venta, meta y KPIs del RDS. */
  reportWeek: WeeklyPeriod;
  /** Semana inmediata siguiente: aquí se aplican las metas de Cuota Justa. */
  quotaWeek: WeeklyPeriod;
  status: "NEW" | "DRAFT" | "FINALIZED";
  recordId: string | null;
  quotaSavedAt: string | null;
  quotaSavedBy: string | null;
  reportSavedAt: string | null;
  reportSavedBy: string | null;
  reportDirty: boolean;
  finalizedAt: string | null;
  finalizedBy: string | null;
  plan: WeeklyPerformancePlan;
  quota: FairQuotaResult;
  schedules: Record<string, Record<string, string>>;
  report: { columns: WeeklyCloseColumn[]; store: WeeklyCloseColumn; whatsappBudget: number };
  history: Array<{
    reportWeekStart: string;
    reportWeekEnd: string;
    reportWeekNumber: number;
    quotaWeekStart: string;
    quotaWeekEnd: string;
    quotaWeekNumber: number;
    status: "DRAFT" | "FINALIZED";
    quotaSavedAt: string | null;
    reportSavedAt: string | null;
    updatedAt: string;
  }>;
};

export type SaveWeeklyPerformanceInput = {
  minimums: Record<string, number>;
  percentages?: Record<string, Record<string, number>>;
  upliftPercent?: number;
  whatsappBudget?: number;
  scope?: "quota" | "report";
  action?: "draft" | "finalize";
  note?: string;
};

export async function getWeeklyPerformance(
  storeId: string,
  reportDate: Date,
  quotaDate?: Date,
  db: Prisma.TransactionClient = prisma
): Promise<WeeklyPerformanceState> {
  const { report } = weeklyPerformancePeriods(reportDate, quotaDate);
  const saved = await db.weeklyPerformanceClose.findUnique({
    where: { storeId_weekStart: { storeId, weekStart: report.weekStart } }
  });
  const storedQuotaStart = saved?.quotaSavedAt
    ? readPlan(saved.plan)?.quotaWeekStart ?? dayKey(new Date(report.weekStart.getTime() + 7 * DAY_MS))
    : null;
  const effectiveQuotaDate = storedQuotaStart
    ? new Date(`${storedQuotaStart}T00:00:00.000Z`)
    : quotaDate;
  const { quota: quotaPeriod } = weeklyPerformancePeriods(reportDate, effectiveQuotaDate);
  const reportDates = weekDates(report.weekStart);
  const quotaDates = weekDates(quotaPeriod.weekStart);
  const previousReportStart = new Date(report.weekStart.getTime() - 7 * DAY_MS);
  const [
    store, people, quotaSchedules, reportSchedules, previousSaved,
    history, reportRows, quotaRows, whatsappTarget
  ] = await Promise.all([
    db.store.findUnique({ where: { id: storeId }, select: { id: true, name: true } }),
    db.user.findMany({
      where: { storeId, ...PERSON_WHERE, role: { in: [...TEAM_ROLES] } },
      select: { id: true, name: true, role: true, photoUrl: true, employeeNumber: true, hasSalesTarget: true },
      orderBy: [{ role: "asc" }, { name: "asc" }]
    }),
    db.schedule.findMany({
      where: { storeId, date: { gte: quotaPeriod.weekStart, lte: quotaPeriod.weekEnd } },
      select: { userId: true, date: true, status: true, statusRaw: true }
    }),
    db.schedule.findMany({
      where: { storeId, date: { gte: report.weekStart, lte: report.weekEnd } },
      select: { userId: true, date: true, status: true, statusRaw: true }
    }),
    db.weeklyPerformanceClose.findUnique({
      where: { storeId_weekStart: { storeId, weekStart: previousReportStart } },
      select: { plan: true }
    }),
    db.weeklyPerformanceClose.findMany({
      where: { storeId }, orderBy: { weekStart: "desc" }, take: 12,
      select: {
        weekStart: true, weekEnd: true, weekNumber: true, status: true,
        quotaSavedAt: true, reportSavedAt: true, updatedAt: true, plan: true
      }
    }),
    db.kpi.findMany({
      where: { storeId, date: { gte: report.weekStart, lte: report.weekEnd } },
      include: { user: { select: { name: true, role: true, photoUrl: true } } },
      orderBy: [{ date: "asc" }, { userId: "asc" }]
    }),
    db.kpi.findMany({
      where: { storeId, date: { gte: quotaPeriod.weekStart, lte: quotaPeriod.weekEnd } },
      select: { date: true, dailyGoal: true }
    }),
    db.kpiTarget.findUnique({
      where: { storeId_metric_period: { storeId, metric: "whatsapp", period: "SEMANA" } },
      select: { value: true }
    })
  ]);
  if (!store) throw new Error("Tienda no encontrada.");

  /*
   * ⚠️ El orden se fija AQUI, sobre la lista misma, y no solo al armar las
   * columnas. De `people` cuelgan tres cosas --el reparto diario de Cuota
   * Justa, la rejilla de horarios y las columnas del RDS-- y arreglar una sola
   * dejaba las otras dos en alfabetico, que fue exactamente lo que paso al
   * primer intento: las columnas salian bien y el reparto seguia mal.
   *
   * Prisma no puede ordenarlo en la consulta: `employeeNumber` es una columna
   * de TEXTO y ahi «113642» va antes que «95739». Se ordena en memoria, con la
   * misma regla que usan el RDS y Retool.
   */
  const orden = ordenDelEquipo(
    people.map((persona) => ({
      id: persona.id,
      role: persona.role as KpiReportItem["role"],
      employeeNumber: persona.employeeNumber
    }))
  );
  people.sort(
    (izq, der) =>
      (orden.get(izq.id) ?? Number.MAX_SAFE_INTEGER) - (orden.get(der.id) ?? Number.MAX_SAFE_INTEGER)
  );

  const historyView = history.map((item) => {
    const savedQuotaStart = item.quotaSavedAt ? readPlan(item.plan)?.quotaWeekStart : null;
    const next = reconstructRdvWeek(savedQuotaStart
      ? new Date(`${savedQuotaStart}T00:00:00.000Z`)
      : new Date(item.weekStart.getTime() + 7 * DAY_MS));
    return {
      reportWeekStart: dayKey(item.weekStart),
      reportWeekEnd: dayKey(item.weekEnd),
      reportWeekNumber: item.weekNumber,
      quotaWeekStart: dayKey(next.weekStart),
      quotaWeekEnd: dayKey(next.weekEnd),
      quotaWeekNumber: next.weekNumber,
      status: item.status,
      quotaSavedAt: item.quotaSavedAt?.toISOString() ?? null,
      reportSavedAt: item.reportSavedAt?.toISOString() ?? null,
      updatedAt: item.updatedAt.toISOString()
    };
  });
  const frozen = saved?.status === "FINALIZED" ? readSnapshot(saved.snapshot) : null;
  if (frozen) {
    return {
      ...frozen,
      status: "FINALIZED",
      recordId: saved!.id,
      quotaSavedAt: saved!.quotaSavedAt?.toISOString() ?? null,
      quotaSavedBy: saved!.quotaSavedBy ?? null,
      reportSavedAt: saved!.reportSavedAt?.toISOString() ?? saved!.finalizedAt?.toISOString() ?? null,
      reportSavedBy: saved!.reportSavedBy ?? saved!.finalizedBy ?? null,
      reportDirty: false,
      finalizedAt: saved!.finalizedAt?.toISOString() ?? frozen.finalizedAt,
      finalizedBy: saved!.finalizedBy ?? frozen.finalizedBy,
      history: historyView
    };
  }

  const team: FairQuotaPerson[] = people.filter(participaEnCuota).map((person) => ({
    userId: person.id,
    name: person.name,
    role: person.role as FairQuotaPerson["role"],
    photoUrl: person.photoUrl
  }));
  const scheduleGrid = buildScheduleGrid(team, quotaDates, quotaSchedules);
  const quotaPresence = Object.fromEntries(quotaDates.map((date) => [
    date,
    team.filter((person) => isWorkingStatus(scheduleGrid[person.userId]?.[date])).map((person) => person.userId)
  ]));
  const rawSavedPlan = readPlan(saved?.plan);
  const legacyQuotaStart = dayKey(new Date(report.weekStart.getTime() + 7 * DAY_MS));
  const savedPlan = saved?.quotaSavedAt && rawSavedPlan
    && (rawSavedPlan.quotaWeekStart ?? legacyQuotaStart) === dayKey(quotaPeriod.weekStart)
    ? rawSavedPlan
    : null;
  const priorPlan = readPlan(previousSaved?.plan);
  const defaultReportWhatsappBudget = priorPlan?.whatsappBudget
    ?? (whatsappTarget ? Number(whatsappTarget.value) : 0);
  const plan: WeeklyPerformancePlan = savedPlan ?? {
    minimums: deriveMinimums(quotaDates, quotaRows),
    upliftPercent: 15,
    whatsappBudget: whatsappTarget ? Number(whatsappTarget.value) : 0,
    reportWhatsappBudget: defaultReportWhatsappBudget,
    quotaWeekStart: dayKey(quotaPeriod.weekStart)
  };
  /*
   * ⚠️ Al LEER se podan los porcentajes que el horario actual ya no admite.
   *
   * Guardas la Cuota Justa, el equipo pide dias, mueves los horarios: de pronto
   * hay porcentaje para quien ya no labora. Antes eso LANZABA al abrir la
   * pantalla y te dejaba fuera de la unica pantalla donde podias arreglarlo.
   * Al guardar se sigue rechazando, que ahi si es una afirmacion imposible.
   */
  const poda = podarPorcentajesCaducados(plan.percentages, team, quotaPresence);
  const quota = calculateFairQuota({
    dates: quotaDates,
    people: team,
    presence: quotaPresence,
    ...plan,
    percentages: poda.percentages
  });
  quota.warnings.push(...poda.avisos);

  // El presupuesto del RDS pertenece a la Cuota Justa preparada en el cierre
  // anterior. Mientras no exista ese cierre, se conserva el target vigente.
  const reportWhatsappBudget = plan.reportWhatsappBudget ?? defaultReportWhatsappBudget;
  const reportView = buildReport(reportRows, people, reportSchedules, reportDates, reportWhatsappBudget);
  const reportDirty = Boolean(saved?.reportSavedAt)
    && weeklyReportChanged(saved?.reportSnapshot, reportView);

  return {
    store,
    reportWeek: periodView(report, reportDates),
    quotaWeek: periodView(quotaPeriod, quotaDates),
    status: saved?.status ?? "NEW",
    recordId: saved?.id ?? null,
    quotaSavedAt: saved?.quotaSavedAt?.toISOString() ?? null,
    quotaSavedBy: saved?.quotaSavedBy ?? null,
    reportSavedAt: saved?.reportSavedAt?.toISOString() ?? null,
    reportSavedBy: saved?.reportSavedBy ?? null,
    reportDirty,
    finalizedAt: saved?.finalizedAt?.toISOString() ?? null,
    finalizedBy: saved?.finalizedBy ?? null,
    plan,
    quota,
    schedules: scheduleGrid,
    report: reportView,
    history: historyView
  };
}

export class WeeklyConflict extends Error {
  constructor() {
    super("La semana o los datos del cierre cambiaron. Actualiza Cuota Justa antes de guardar.");
  }
}

export async function saveWeeklyPerformance(
  storeId: string,
  reportDate: Date,
  quotaDate: Date,
  input: SaveWeeklyPerformanceInput,
  actor: string
): Promise<WeeklyPerformanceState> {
  try {
    // Incluye la lectura, el recálculo y el cierre. Dos primeros guardados
    // simultáneos tampoco pueden elegir semanas diferentes para el mismo RDS.
    return await prisma.$transaction(
      tx => saveInTransaction(tx, storeId, reportDate, quotaDate, input, actor),
      { isolationLevel: "Serializable", timeout: 30_000 }
    );
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) {
      throw new WeeklyConflict();
    }
    throw error;
  }
}

async function saveInTransaction(
  tx: Prisma.TransactionClient,
  storeId: string,
  reportDate: Date,
  quotaDate: Date,
  input: SaveWeeklyPerformanceInput,
  actor: string
): Promise<WeeklyPerformanceState> {
  const { report, quota: quotaPeriod } = weeklyPerformancePeriods(reportDate, quotaDate);
  const scope = input.scope ?? "quota";
  const preview = await getWeeklyPerformance(storeId, reportDate, quotaDate, tx);
  if (preview.status === "FINALIZED") throw new Error("Este cierre ya fue finalizado y no admite cambios.");
  if (scope === "report") {
    const reportSavedAt = new Date();
    const reportSnapshot = {
      reportWeek: preview.reportWeek,
      report: preview.report,
      savedAt: reportSavedAt.toISOString(),
      savedBy: actor
    } as unknown as Prisma.InputJsonValue;
    const fallbackPlan = {
      ...preview.plan,
      quotaWeekStart: dayKey(quotaPeriod.weekStart)
    } as unknown as Prisma.InputJsonValue;
    await tx.weeklyPerformanceClose.upsert({
      where: { storeId_weekStart: { storeId, weekStart: report.weekStart } },
      update: {
        weekEnd: report.weekEnd,
        weekNumber: report.weekNumber,
        reportSnapshot,
        reportSavedAt,
        reportSavedBy: actor,
        updatedBy: actor
      },
      create: {
        storeId,
        weekStart: report.weekStart,
        weekEnd: report.weekEnd,
        weekNumber: report.weekNumber,
        upliftPercent: preview.plan.upliftPercent,
        whatsappBudget: preview.plan.whatsappBudget,
        plan: fallbackPlan,
        reportSnapshot,
        reportSavedAt,
        reportSavedBy: actor,
        note: input.note?.trim() || null,
        createdBy: actor,
        updatedBy: actor
      }
    });
    return getWeeklyPerformance(storeId, reportDate, quotaDate, tx);
  }

  const dates = preview.quotaWeek.dates;
  const mismatched = [...Object.keys(input.minimums), ...Object.keys(input.percentages ?? {})]
    .some(date => !dates.includes(date));
  // La primera captura admite días omitidos solo si están vacíos.
  if (preview.quotaWeek.weekStart !== dayKey(quotaPeriod.weekStart) || mismatched ||
      !Object.keys(input.minimums).length ||
      dates.some(date => !Object.hasOwn(input.minimums, date) &&
        (preview.quotaSavedAt || preview.plan.minimums[date] > 0))) throw new WeeklyConflict();

  const plan: WeeklyPerformancePlan = {
    minimums: input.minimums,
    percentages: input.percentages,
    upliftPercent: input.upliftPercent ?? 15,
    whatsappBudget: round2(input.whatsappBudget ?? 0),
    reportWhatsappBudget: preview.report.whatsappBudget,
    quotaWeekStart: dayKey(quotaPeriod.weekStart)
  };
  const presence = Object.fromEntries(preview.quotaWeek.dates.map((date) => [
    date,
    preview.quota.days[0]?.allocations
      .filter((person) => isWorkingStatus(preview.schedules[person.userId]?.[date]))
      .map((person) => person.userId) ?? []
  ]));
  const quota = calculateFairQuota({
    dates: preview.quotaWeek.dates,
    people: preview.quota.days[0]?.allocations.map(({ userId, name, role, photoUrl }) => ({ userId, name, role, photoUrl })) ?? [],
    presence,
    ...plan
  });
  const goalRows = quota.days.flatMap((day) => day.allocations.map((person) => ({
    userId: person.userId,
    date: new Date(`${day.date}T00:00:00.000Z`),
    dailyGoal: person.goal
  })));
  const planJson = plan as unknown as Prisma.InputJsonValue;

  for (const row of goalRows) {
    const rdv = reconstructRdvWeek(row.date);
    await tx.kpi.upsert({
      where: { userId_date: { userId: row.userId, date: row.date } },
      update: { dailyGoal: row.dailyGoal },
      create: {
        userId: row.userId,
        storeId,
        date: row.date,
        dailyGoal: row.dailyGoal,
        weekNumber: rdv.weekNumber,
        weekStart: rdv.weekStart,
        weekEnd: rdv.weekEnd,
        dailySales: 0,
        transactions: 0,
        pieces: 0,
        upt: 0,
        avgTicket: 0,
        ranking: 0,
        monthlySales: 0,
        monthlyGoal: 0
      }
    });
  }
  await tx.weeklyPerformanceClose.upsert({
    where: { storeId_weekStart: { storeId, weekStart: report.weekStart } },
    update: {
      weekEnd: report.weekEnd,
      weekNumber: report.weekNumber,
      upliftPercent: plan.upliftPercent,
      whatsappBudget: plan.whatsappBudget,
      plan: planJson,
      quotaSavedAt: new Date(),
      quotaSavedBy: actor,
      note: input.note?.trim() || null,
      updatedBy: actor
    },
    create: {
      storeId,
      weekStart: report.weekStart,
      weekEnd: report.weekEnd,
      weekNumber: report.weekNumber,
      upliftPercent: plan.upliftPercent,
      whatsappBudget: plan.whatsappBudget,
      plan: planJson,
      quotaSavedAt: new Date(),
      quotaSavedBy: actor,
      note: input.note?.trim() || null,
      createdBy: actor,
      updatedBy: actor
    }
  });
  await tx.kpiTarget.upsert({
    where: { storeId_metric_period: { storeId, metric: "whatsapp", period: "SEMANA" } },
    update: { value: plan.whatsappBudget },
    create: { storeId, metric: "whatsapp", period: "SEMANA", value: plan.whatsappBudget, createdBy: actor }
  });
  await recalculateMonths(storeId, goalRows, tx);

  const refreshed = await getWeeklyPerformance(storeId, reportDate, quotaDate, tx);
  if (input.action === "finalize") {
    const finalizedAt = new Date();
    const snapshot: WeeklyPerformanceState = {
      ...refreshed,
      status: "FINALIZED",
      finalizedAt: finalizedAt.toISOString(),
      finalizedBy: actor
    };
    await tx.weeklyPerformanceClose.update({
      where: { storeId_weekStart: { storeId, weekStart: report.weekStart } },
      data: {
        status: "FINALIZED",
        finalizedAt,
        finalizedBy: actor,
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
        reportSnapshot: {
          reportWeek: refreshed.reportWeek,
          report: refreshed.report,
          savedAt: finalizedAt.toISOString(),
          savedBy: actor
        } as unknown as Prisma.InputJsonValue,
        reportSavedAt: finalizedAt,
        reportSavedBy: actor,
        updatedBy: actor
      }
    });
    return getWeeklyPerformance(storeId, reportDate, quotaDate, tx);
  }
  return refreshed;
}

function buildScheduleGrid(
  people: FairQuotaPerson[],
  dates: string[],
  schedules: Array<{ userId: string; date: Date; status: string; statusRaw: string | null }>
) {
  const grid: Record<string, Record<string, string>> = Object.fromEntries(
    people.map((person) => [person.userId, Object.fromEntries(dates.map((date) => [date, "OFF"]))])
  );
  for (const schedule of schedules) {
    const date = dayKey(schedule.date);
    if (grid[schedule.userId]?.[date] !== undefined) grid[schedule.userId][date] = schedule.status;
  }
  return grid;
}

function buildReport(
  rows: Parameters<typeof aggregateKpis>[0],
  people: Array<{
    id: string;
    name: string;
    role: string;
    photoUrl: string | null;
    // Lo pide `ordenDelEquipo` para colocar las columnas; ver más abajo.
    employeeNumber: string;
  }>,
  schedules: Array<{ userId: string; date: Date; status: string; statusRaw: string | null }>,
  dates: string[],
  whatsappBudget: number
) {
  const workingKeys = buildWorkingScheduleKeys(schedules);
  const reports = aggregateKpis(rows, false, workingKeys);
  const withData = new Set(reports.map((item) => item.userId));
  const full: KpiReportItem[] = [
    ...reports,
    ...people.filter((person) => !withData.has(person.id)).map((person) => zeroReport(person, 0))
  ];
  const store = aggregateStore(
    full,
    aggregateStoreTraffic(rows.filter((row): row is typeof row & { date: Date } => row.date instanceof Date))
  ) ?? zeroReport({ id: "store", name: "Tienda", role: "GERENTE", photoUrl: null }, 0);
  const presence = new Map(dates.map((date) => [
    date,
    new Set(schedules
      .filter((item) => dayKey(item.date) === date && isWorkingStatus(item.status))
      .map((item) => item.userId))
  ]));
  const roles = new Map(people.map((person) => [person.id, person.role as KpiReportItem["role"]]));
  const whatsappByUser = distributeWhatsappBudget(whatsappBudget, presence, roles);
  /*
   * ⚠️ El orden llega ya hecho desde arriba --`ordenDelEquipo` sobre la lista
   * completa-- y se pasa explicito para que `buildWeeklyCloseColumns` no caiga
   * a su desempate por nombre.
   */
  const orden = ordenDelEquipo(
    people.map((persona) => ({
      id: persona.id,
      role: persona.role as KpiReportItem["role"],
      employeeNumber: persona.employeeNumber
    }))
  );
  return {
    columns: buildWeeklyCloseColumns(full, store, whatsappBudget, whatsappByUser, orden),
    store: buildWeeklyCloseColumn(store, store, whatsappBudget),
    whatsappBudget
  };
}

function zeroReport(person: { id: string; name: string; role: string; photoUrl: string | null }, goal: number): KpiReportItem {
  return {
    userId: person.id,
    userName: person.name,
    role: person.role as KpiReportItem["role"],
    avatar: person.name.slice(0, 2).toUpperCase(),
    photoUrl: person.photoUrl,
    sales: 0,
    goal,
    achievement: 0,
    transactions: 0,
    pieces: 0,
    upt: null,
    aur: null,
    ept: null,
    conversion: null,
    traffic: null,
    ranking: 0,
    grossSales: null,
    orkestraSales: null,
    orkestraTransactions: null,
    orkestraPieces: null,
    crmTransactions: null,
    posTransactions: null,
    discountAmount: null,
    discountMargin: null,
    discountLimit: null,
    commissionAmount: 0,
    commissionPercent: 0,
    commissionMinimum: null
  };
}

function readPlan(value: unknown): WeeklyPerformancePlan | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  if (!item.minimums || typeof item.minimums !== "object") return null;
  return {
    minimums: numberRecord(item.minimums),
    percentages: item.percentages && typeof item.percentages === "object"
      ? Object.fromEntries(Object.entries(item.percentages as Record<string, unknown>)
        .map(([date, percentages]) => [date, numberRecord(percentages)]))
      : undefined,
    upliftPercent: numberOr(item.upliftPercent, 15),
    whatsappBudget: numberOr(item.whatsappBudget, 0),
    reportWhatsappBudget: item.reportWhatsappBudget === undefined
      ? undefined
      : numberOr(item.reportWhatsappBudget, 0),
    quotaWeekStart: typeof item.quotaWeekStart === "string" ? item.quotaWeekStart : undefined
  };
}

function readSnapshot(value: unknown): WeeklyPerformanceState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Partial<WeeklyPerformanceState> & { week?: WeeklyPeriod };
  if (item.store && item.reportWeek && item.quotaWeek && item.plan && item.quota && item.report) {
    return item as WeeklyPerformanceState;
  }
  // Compatibilidad con el primer formato, que usaba la misma semana para CJ y RDS.
  if (item.store && item.week && item.plan && item.quota && item.report) {
    return { ...item, reportWeek: item.week, quotaWeek: item.week } as WeeklyPerformanceState;
  }
  return null;
}

function periodView(period: ReturnType<typeof reconstructRdvWeek>, dates: string[]): WeeklyPeriod {
  return { weekNumber: period.weekNumber, weekStart: dates[0], weekEnd: dates[6], dates };
}
function numberRecord(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, numberOr(item, 0)]));
}
function deriveMinimums(dates: string[], rows: Array<{ date: Date; dailyGoal: unknown }>) {
  const goals = new Map<string, number>();
  for (const row of rows) {
    const date = dayKey(row.date);
    goals.set(date, (goals.get(date) ?? 0) + numberOr(row.dailyGoal, 0));
  }
  return Object.fromEntries(dates.map((date) => [date, round2((goals.get(date) ?? 0) / 1.15)]));
}
function numberOr(value: unknown, fallback: number) { const number = Number(value); return Number.isFinite(number) ? number : fallback; }
function isWorkingStatus(status: string | undefined) { return status === "WORKING" || status === "INVENTORY"; }
function dayKey(date: Date) { return date.toISOString().slice(0, 10); }
function weekDates(start: Date) { return Array.from({ length: 7 }, (_, index) => dayKey(new Date(start.getTime() + index * DAY_MS))); }
function round2(value: number) { return Math.round((value + Number.EPSILON) * 100) / 100; }
