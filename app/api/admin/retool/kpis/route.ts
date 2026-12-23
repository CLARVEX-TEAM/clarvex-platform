import { NextResponse } from "next/server";
import { isApiError } from "@/lib/api";
import { commissionReference, commissionScenarios, formatCommissionLevel, projectMonthlyCommission, type CommissionBasis } from "@/lib/commission";
import { buildCommissionPerson } from "@/lib/commission-read";
import { requireAdminCapture } from "@/lib/admin-capture-auth";
import { semanaRetail } from "@/lib/calendario-retail";
import { lineasDeGerencia, type LineaGerencia, type PersonaGerencia } from "@/lib/comision-gerencia";
import { PERSON_WHERE } from "@/lib/store-people";
import { resolveMonterreyDate } from "@/lib/cron-time";
import { buildWeekHistory } from "@/lib/kpi-history";
import { parsePeriodDate, type KpiPeriod } from "@/lib/kpi-period";
import { ventaPorDia } from "@/lib/kpi-dias";
import { computeMonthWeeks, computeReceiptLine, localDateKey } from "@/lib/kpi-view";
import type { KpiResponse } from "@/lib/kpi-view";
import type { KpiReportItem } from "@/lib/kpi-report";
import type { CommissionRule, Role } from "@/lib/types";
import { prisma } from "@/lib/prisma";
import { construirComparativo, metaPendiente, proyectarMes, ventanasDelComparativo } from "@/lib/comparativo-mes";
import { leerHistorico } from "@/lib/comparativo-historico";
import { origenDeLaVenta } from "@/lib/origen-venta-consulta";
import { construirRankingAnual, ventanaDelRanking } from "@/lib/ranking-anual";
import { requireSessionOrRetool } from "@/lib/retool-auth";
import { signR2Url } from "@/lib/r2";
import { getKpiReport } from "@/lib/services/kpi-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DIAS = 45;

/** Un importe opcional de la URL: vacío usa el valor por omisión; algo raro, null. */
function importe(params: URLSearchParams, nombre: string, omision: number): number | null {
  const crudo = params.get(nombre);
  if (crudo === null || crudo.trim() === "") return omision;
  const valor = Number(crudo);
  return Number.isFinite(valor) && valor >= 0 && valor <= 100_000_000 ? valor : null;
}

function enrichCommissionItem(item: KpiReportItem, role: Role, rules: CommissionRule[], basis: CommissionBasis, includeScenarios = false): KpiReportItem {
  const commission = buildCommissionPerson(item, rules, role, basis);
  return {
    ...item,
    commissionAmount: commission.commissionAmount,
    commissionPercent: commission.commissionPercent,
    commissionMinimum: commission.hasMinimum ? commission.minimum : null,
    ...(includeScenarios ? {
      commissionScenarios: commissionScenarios({
        sales: item.sales,
        goal: item.goal,
        minimum: item.commissionMinimum,
        rules,
        role,
        basis
      }).map((scenario) => ({
        level: scenario.level,
        sales: scenario.sales,
        remaining: scenario.remaining,
        amount: scenario.amount,
        levelLabel: formatCommissionLevel(scenario.rule)
      }))
    } : {})
  };
}

async function signReportPhotos(report: KpiResponse): Promise<KpiResponse> {
  const people = [report.store, report.own, ...report.team].filter((person) => person !== null);
  const signed = await Promise.all(people.map(async (person) => [person.userId, await signR2Url(person.photoUrl)] as const));
  const photos = new Map(signed);
  const sign = <T extends { userId: string; photoUrl: string | null }>(person: T): T => ({ ...person, photoUrl: photos.get(person.userId) ?? null });
  return {
    ...report,
    store: report.store ? sign(report.store) : null,
    own: report.own ? sign(report.own) : null,
    team: report.team.map(sign)
  };
}

/**
 * La administración de plataforma ve la comisión de cada persona de gerencia.
 * Solo se concede por la puerta del backend de Retool (con su secreto), que es
 * quien sabe si la cuenta es la administrativa: una sesión de la app nunca lo pide.
 */
async function gerenciaVisible(request: Request, storeId: string): Promise<PersonaGerencia[] | null> {
  if (new URL(request.url).searchParams.get("gerencia") !== "1") return null;
  if (requireAdminCapture(request)) return null;
  return prisma.user.findMany({
    where: { storeId, ...PERSON_WHERE, role: { in: ["GERENTE", "SUBGERENTE"] } },
    select: { id: true, name: true, role: true, photoUrl: true }
  });
}

async function firmarGerencia(lineas: LineaGerencia[]): Promise<LineaGerencia[]> {
  return Promise.all(lineas.map(async (linea) => ({ ...linea, photoUrl: await signR2Url(linea.photoUrl) })));
}

export async function GET(request: Request) {
  const session = await requireSessionOrRetool(request, ["GERENTE", "SUBGERENTE"]);
  if (isApiError(session)) return session;
  const url = new URL(request.url);
  const storeId = session.storeId;
  const view = url.searchParams.get("view") ?? "report";
  const gerencia = await gerenciaVisible(request, storeId);

  if (view === "report") {
    const periodParam = url.searchParams.get("period") ?? "week";
    if (periodParam !== "week" && periodParam !== "month") return NextResponse.json({ error: "period debe ser week o month." }, { status: 400 });
    const selectedDate = parsePeriodDate(url.searchParams.get("date"));
    if (!selectedDate) return NextResponse.json({ error: "date debe usar formato YYYY-MM-DD." }, { status: 400 });
    const baseReport = await getKpiReport(session, { period: periodParam as KpiPeriod, selectedDate });
    const report: KpiResponse = {
      ...baseReport,
      store: baseReport.store
        ? enrichCommissionItem(baseReport.store, session.role, baseReport.commissionRules, baseReport.commissionBasis, true)
        : null,
      team: baseReport.team.map((item) => item.role === "ASESOR"
        ? enrichCommissionItem(item, "ASESOR", baseReport.commissionRules, baseReport.commissionBasis)
        : item)
    };
    const monthWeeks = computeMonthWeeks(report);
    const store = report.store;
    const projection = monthWeeks && store && store.sales > 0
      ? projectMonthlyCommission({
          salesToDate: store.sales,
          minimumToDate: commissionReference({ goal: store.goal, minimum: store.commissionMinimum, basis: report.commissionBasis }),
          weeksElapsed: monthWeeks.weeksElapsed,
          totalWeeks: monthWeeks.totalWeeks,
          rules: report.commissionRules,
          role: session.role
        })
      : null;
    const salesProjection = monthWeeks && store && store.sales > 0 && store.goal > 0
      ? {
          ...monthWeeks,
          projectedSales: (store.sales / monthWeeks.weeksElapsed) * monthWeeks.totalWeeks,
          goal: store.goal,
          achievement: Math.round((((store.sales / monthWeeks.weeksElapsed) * monthWeeks.totalWeeks) / store.goal) * 100)
        }
      : null;
    const enriched = {
      ...report,
      projection: projection && monthWeeks ? { ...monthWeeks, ...projection } : null,
      salesProjection,
      ...(gerencia && store ? { gerencia: await firmarGerencia(lineasDeGerencia(store, gerencia, report.commissionRules, report.commissionBasis)) } : {})
    };
    return NextResponse.json({ ok: true, report: await signReportPhotos(enriched) }, { headers: { "Cache-Control": "private, no-store" } });
  }

  if (view === "receipts") {
    const starts = (url.searchParams.get("months") ?? "").split(",").filter(Boolean).slice(0, 12);
    if (starts.length === 0 || starts.some((date) => !DATE_RE.test(date))) return NextResponse.json({ error: "Meses inválidos." }, { status: 400 });
    const today = localDateKey(new Date());
    const receipts = await Promise.all(starts.map(async (start) => {
      const report = await getKpiReport(session, { period: "month", selectedDate: new Date(`${start}T00:00:00.000Z`) });
      if (!report.store) return null;
      const main = computeReceiptLine(report.store, session.role, report.commissionRules, report.commissionBasis);
      const team = report.team.filter((item) => item.role === "ASESOR").map((item) => computeReceiptLine(item, "ASESOR", report.commissionRules, report.commissionBasis));
      return {
        label: report.retailMonthLabel ?? start,
        start,
        isCurrent: today >= report.startDate && today <= report.endDate,
        main: { ...main, photoUrl: await signR2Url(main.photoUrl) },
        team: await Promise.all(team.map(async (person) => ({ ...person, photoUrl: await signR2Url(person.photoUrl) }))),
        ...(gerencia ? { gerencia: await firmarGerencia(lineasDeGerencia(report.store, gerencia, report.commissionRules, report.commissionBasis)) } : {})
      };
    }));
    return NextResponse.json({ ok: true, receipts: receipts.filter((receipt) => receipt !== null).sort((a, b) => b.start.localeCompare(a.start)) }, { headers: { "Cache-Control": "private, no-store" } });
  }

  if (view === "days") {
    const start = url.searchParams.get("start") ?? "";
    const end = url.searchParams.get("end") ?? "";
    if (!DATE_RE.test(start) || !DATE_RE.test(end) || start > end) return NextResponse.json({ error: "Rango de días inválido." }, { status: 400 });
    const desde = new Date(`${start}T00:00:00.000Z`);
    const hasta = new Date(`${end}T00:00:00.000Z`);
    if ((hasta.getTime() - desde.getTime()) / 86_400_000 > MAX_DIAS) return NextResponse.json({ error: `El rango no puede pasar de ${MAX_DIAS} días.` }, { status: 400 });
    const rows = await prisma.kpi.findMany({
      where: { storeId, date: { gte: desde, lte: hasta }, user: { checklistOnly: false } },
      select: {
        date: true, userId: true, salesCapturedAt: true, dailySales: true, dailyGoal: true, transactions: true, pieces: true, traffic: true,
        user: { select: { name: true, role: true, photoUrl: true } }
      }
    });
    const dias = ventaPorDia(rows.map((row) => ({
      date: row.date,
      userId: row.userId,
      salesCapturedAt: row.salesCapturedAt,
      name: row.user.name,
      role: row.user.role,
      photoUrl: row.user.photoUrl,
      dailySales: Number(row.dailySales),
      dailyGoal: Number(row.dailyGoal),
      transactions: row.transactions,
      pieces: row.pieces,
      traffic: row.traffic
    })), { inicio: start, fin: end, hoy: resolveMonterreyDate().dateKey, soloUserId: null });
    const signed = await Promise.all(dias.map(async (day) => ({
      ...day,
      personas: await Promise.all(day.personas.map(async (person) => ({ ...person, photoUrl: await signR2Url(person.photoUrl) })))
    })));
    return NextResponse.json({ ok: true, dias: signed }, { headers: { "Cache-Control": "private, no-store" } });
  }

  if (view === "history") {
    const weeksParam = Number(url.searchParams.get("weeks") ?? "12");
    const weeksLimit = Number.isFinite(weeksParam) ? Math.min(26, Math.max(4, Math.trunc(weeksParam))) : 12;
    const weekStarts = await prisma.kpi.findMany({
      where: { storeId, weekNumber: { not: null }, weekStart: { not: null }, weekEnd: { not: null } },
      distinct: ["weekStart"],
      select: { weekStart: true },
      orderBy: { weekStart: "desc" },
      take: 400
    });
    const sundays = Array.from(new Set(weekStarts.flatMap((row) => row.weekStart ? [sundayKey(row.weekStart)] : []))).sort((a, b) => b.localeCompare(a));
    const oldestKey = sundays[Math.min(weeksLimit, sundays.length) - 1];
    if (!oldestKey) return NextResponse.json({ ok: true, weeks: [] }, { headers: { "Cache-Control": "private, no-store" } });
    const rows = await prisma.kpi.findMany({
      where: { storeId, weekNumber: { not: null }, weekStart: { gte: new Date(`${oldestKey}T00:00:00.000Z`) } },
      include: { user: { select: { name: true, role: true, photoUrl: true } } },
      orderBy: [{ date: "asc" }, { userId: "asc" }]
    });
    return NextResponse.json({ ok: true, weeks: buildWeekHistory(rows) }, { headers: { "Cache-Control": "private, no-store" } });
  }

  if (view === "ranking") {
    const hoy = new Date(`${resolveMonterreyDate().dateKey}T00:00:00.000Z`);
    // Año RETAIL: el 1 y 2 de enero de 2027 todavía son diciembre de 2026.
    const enCurso = semanaRetail(hoy).anio;
    const anio = Number(url.searchParams.get("year") ?? enCurso);
    if (!Number.isInteger(anio) || anio < 2026 || anio > enCurso) return NextResponse.json({ error: "Año inválido." }, { status: 400 });
    const { desde, hasta } = ventanaDelRanking(anio);
    const where = { storeId, date: { gte: desde, lte: hasta }, user: { checklistOnly: false } };
    const [filas, horarios] = await Promise.all([
      prisma.kpi.findMany({ where, include: { user: { select: { name: true, role: true, photoUrl: true } } } }),
      prisma.schedule.findMany({ where, select: { userId: true, date: true, status: true, statusRaw: true } })
    ]);
    const ranking = construirRankingAnual({ anio, hoy, filas, horarios });
    const firmado = ranking && {
      ...ranking,
      personas: await Promise.all(ranking.personas.map(async (persona) => ({ ...persona, photoUrl: await signR2Url(persona.photoUrl) })))
    };
    return NextResponse.json({ ok: true, ranking: firmado }, { headers: { "Cache-Control": "private, no-store" } });
  }

  // El mes contra el año anterior, con su proyección de cierre. Solo lectura.
  if (view === "comparativo") {
    const { dateKey } = resolveMonterreyDate();
    const hoy = new Date(`${dateKey}T00:00:00.000Z`);
    const objetivoGerencia = importe(url.searchParams, "objetivoGerencia", 0);
    const objetivoAsesor = importe(url.searchParams, "objetivoAsesor", 0);
    if (objetivoGerencia === null || objetivoAsesor === null) return NextResponse.json({ error: "Objetivo de comisión inválido." }, { status: 400 });
    const { actual, anterior } = ventanasDelComparativo(hoy);
    // Quien ya no está activo SÍ cuenta: su venta es del mes.
    const consulta = ({ desde, hasta }: { desde: Date; hasta: Date }) => prisma.kpi.findMany({
      where: { storeId, date: { gte: desde, lte: hasta }, user: { checklistOnly: false } },
      select: {
        date: true, userId: true, salesCapturedAt: true, dailySales: true, dailyGoal: true, commissionMinimum: true,
        transactions: true, pieces: true, traffic: true, user: { select: { name: true, role: true, photoUrl: true } }
      }
    });
    const [filas, filasAnterior, report, origenVenta, historico, delPuesto] = await Promise.all([
      consulta(actual),
      consulta(anterior),
      getKpiReport(session, { period: "month", selectedDate: hoy }),
      origenDeLaVenta(storeId, dateKey),
      leerHistorico(storeId),
      gerencia ? null : prisma.user.findMany({
        where: { storeId, ...PERSON_WHERE, role: session.role }, select: { id: true, name: true, role: true, photoUrl: true }
      })
    ]);
    const comparativo = construirComparativo({ hoy, filas, filasAnterior, historico: historico.dias });
    const sugerida = metaPendiente(comparativo, historico.metaPendiente[comparativo.inicio] ?? null);
    const metaExtra = importe(url.searchParams, "metaExtra", sugerida);
    if (metaExtra === null) return NextResponse.json({ error: "Meta por cargar inválida." }, { status: 400 });
    // Cada puesto ve su comisión; las dos, solo la cuenta administrativa.
    // Una cuenta de Retool cuyo correo no está en Clarvex solo se reconoce si es la única del puesto.
    const propia = delPuesto?.find((persona) => persona.id === session.userId) ?? (delPuesto?.length === 1 ? delPuesto[0] : undefined);
    const visibles = gerencia ?? (propia ? [propia] : []);
    const proyeccion = proyectarMes({
      comparativo, metaExtra, objetivoGerencia, objetivoAsesor,
      gerencia: visibles.map(({ id, ...persona }) => ({ ...persona, userId: id })),
      rules: report.commissionRules, basis: report.commissionBasis
    });
    const lineas = await Promise.all(proyeccion.lineas.map(async (linea) => ({ ...linea, photoUrl: await signR2Url(linea.photoUrl) })));
    const { personas: _personas, ...mes } = comparativo;
    return NextResponse.json({
      ok: true,
      comparativo: { ...mes, consultadoEn: new Date().toISOString(), origenVenta: origenVenta?.texto ?? null, metaPendiente: sugerida, proyeccion: { ...proyeccion, lineas } }
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  return NextResponse.json({ error: "Vista inválida." }, { status: 400 });
}

function sundayKey(date: Date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - day.getUTCDay());
  return day.toISOString().slice(0, 10);
}
