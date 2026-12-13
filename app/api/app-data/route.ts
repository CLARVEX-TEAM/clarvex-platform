import { NextResponse } from "next/server";
import { isApiError, requireSession } from "@/lib/api";
import { buildUserDashboardKpi, dashboardDateKey, dashboardDateRange } from "@/lib/dashboard-kpi";
import { toKpiPayload } from "@/lib/kpi-payload";
import { prisma } from "@/lib/prisma";
import { signR2Url } from "@/lib/r2";
import { serializePending } from "@/lib/pending";
import { hoursBalances } from "@/lib/hours-account";
import { paidDaysBalances } from "@/lib/paid-days-account";
import { vacationBalances } from "@/lib/vacation-account";
import { RP_ID } from "@/lib/webauthn";

export const dynamic = "force-dynamic";

const HISTORY_SIZE = 25;
const scopes = ["dashboard", "users", "team", "plans", "pendings", "logs", "announcements"];

export async function GET(request: Request) {
  const session = await requireSession();
  if (isApiError(session)) return session;
  const params = new URL(request.url).searchParams;
  const scope = params.get("scope");
  const cursor = params.get("before");
  if ((scope !== null && !scopes.includes(scope)) || (cursor !== null &&
      (scope !== "pendings" || !/^[a-zA-Z0-9_-]{1,128}$/.test(cursor)))) {
    return NextResponse.json({ error: "Vista o página inválida." }, { status: 400 });
  }
  // Sin scope se conserva el contrato de clientes anteriores.
  const full = scope === null;
  const dashboard = full || scope === "dashboard";
  const team = full || scope === "team";
  const manager = session.role !== "ASESOR";
  const pendingWhere = { storeId: session.storeId, ...(manager ? {} : { ownerId: session.userId }) };
  const own = manager ? {} : { userId: session.userId };
  // Por defecto solo usuarios ACTIVOS y de carne y hueso: un asesor desactivado
  // no debe aparecer en cumpleaños, ranking ni equipo, y el usuario "kiosko"
  // (checklistOnly, el celular del cierre) tampoco — es una cuenta de dispositivo,
  // no un integrante. La pantalla de gestión de equipo (/equipo) pide
  // includeInactive=1 para poder reactivar cuentas y gestionar el modo kiosko.
  const includeInactive = team && params.get("includeInactive") === "1" && manager;
  const activeFilter = includeInactive ? {} : { active: true, checklistOnly: false };
  const dashboardDate = dashboardDateKey();
  const dashboardRange = dashboardDateRange(dashboardDate);

  const [users, kpis, dashboardRows, plans, pendings, history, logEntries, announcements, schedules, evidences, commissionRules, commissionStore] = await Promise.all([
    cursor ? [] : prisma.user.findMany({ where: { storeId: session.storeId, ...activeFilter }, orderBy: [{ role: "asc" }, { name: "asc" }] }),
    dashboard || team ? prisma.kpi.findMany({ where: { storeId: session.storeId, ...own,
      ...(scope === "team" ? { date: { gte: dashboardRange.start, lt: dashboardRange.end } } : {})
    }, orderBy: [{ date: "desc" }, { ranking: "asc" }] }) : [],
    dashboard ? prisma.kpi.findMany({
      // Gerencia: todas las filas del día (para el TOTAL de tienda). Asesor: solo la suya.
      where: {
        storeId: session.storeId,
        ...(manager ? {} : { userId: session.userId }),
        date: { gte: dashboardRange.start, lt: dashboardRange.end }
      },
      select: { dailyGoal: true, dailySales: true, transactions: true, pieces: true, traffic: true }
    }) : [],
    dashboard || scope === "plans" ? prisma.dayPlan.findMany({ where: { storeId: session.storeId, ...(manager ? {} : { userId: session.userId, publishedAt: { not: null } }) }, include: { activities: true }, orderBy: { date: "desc" } }) : [],
    !cursor && (dashboard || scope === "pendings") ? prisma.pending.findMany({
      where: { ...pendingWhere, ...(full ? {} : { status: { not: "COMPLETADO" as const } }) },
      include: { cursos: true }, orderBy: [{ priority: "desc" }, { dueDate: "asc" }, { id: "asc" }]
    }) : [],
    scope === "pendings" ? prisma.pending.findMany({
      where: { ...pendingWhere, status: "COMPLETADO", ...(cursor ? { id: { lt: cursor } } : {}) },
      include: { cursos: true }, orderBy: { id: "desc" }, take: HISTORY_SIZE + 1
    }) : [],
    full || scope === "logs" ? prisma.storeLog.findMany({ where: { storeId: session.storeId, ...(manager ? {} : { authorId: session.userId }) }, orderBy: { createdAt: "asc" } }) : [],
    dashboard || scope === "announcements" ? prisma.announcement.findMany({ where: { storeId: session.storeId }, include: { reads: true, reactions: true }, orderBy: { createdAt: "desc" } }) : [],
    dashboard ? prisma.schedule.findMany({ where: { storeId: session.storeId, ...own, ...(full ? {} : { date: dashboardRange.start }) }, orderBy: [{ userId: "asc" }, { date: "asc" }] }) : [],
    full ? prisma.evidence.findMany({ where: { storeId: session.storeId, ...(manager ? {} : { uploadedById: session.userId }) }, orderBy: { createdAt: "desc" } }) : [],
    dashboard ? prisma.commissionRule.findMany({ where: { storeId: session.storeId, ...(manager ? {} : { OR: [{ role: session.role }, { role: null }] }) }, orderBy: [{ active: "desc" }, { role: "asc" }, { minAchievement: "asc" }] }) : [],
    // La BASE de comisión: contra el mínimo o contra la meta. En GUESS ese
    // denominador decide el bracket, y con él el pago.
    dashboard ? prisma.store.findUnique({ where: { id: session.storeId }, select: { commissionBasis: true } }) : null
  ]);
  // Gerencia: TOTAL de tienda del día (suma de colaboradores = TOTALES; meta de
  // gerente/subgerente = meta de tienda). Asesor: su única fila del día.
  const dashboardRow = dashboardRows.length === 0 ? null : {
    dailyGoal: dashboardRows.reduce((total, row) => total + Number(row.dailyGoal), 0),
    dailySales: dashboardRows.reduce((total, row) => total + Number(row.dailySales), 0),
    transactions: dashboardRows.reduce((total, row) => total + row.transactions, 0),
    pieces: dashboardRows.reduce((total, row) => total + row.pieces, 0),
    traffic: dashboardRows.reduce<number | null>((max, row) => row.traffic !== null && (max === null || row.traffic > max) ? row.traffic : max, null)
  };
  const dashboardDaily = buildUserDashboardKpi(dashboardDate, dashboardRow);

  // Evidencias, bitácora y comunicados se sirven con URL firmada de corta vida:
  // el bucket de R2 no expone estos objetos públicamente. La firma es local (no
  // hace red), así que no añade latencia perceptible.
  const [signedEvidenceUrls, signedLogEvidence, signedAnnouncementImages] = await Promise.all([
    Promise.all(evidences.map((evidence) => signR2Url(evidence.url))),
    Promise.all(logEntries.map((entry) => signR2Url(entry.evidenceUrl))),
    Promise.all(announcements.map((announcement) => signR2Url(announcement.imageUrl)))
  ]);

  // Saldo de vacaciones REAL (capturado + ganado en aniversarios − tomado en
  // Horarios). El campo crudo de la BD es solo el punto de partida: mostrarlo tal
  // cual enseñaría un número que se desfasa en cuanto alguien toma vacaciones.
  const vacation = team ? await vacationBalances(users.map((user) => user.id)) : null;
  // Mismo motivo para el pago de días: se gana solo cada semana que se descansa
  // de menos, y el campo crudo se desfasa en silencio.
  const paid = team ? await paidDaysBalances(users.map((user) => user.id)) : null;
  // Y el banco de horas, que hasta ahora solo salia por /api/attendance: sin el
  // no habia forma de ver los tres saldos de una persona en el mismo sitio.
  const hours = team ? await hoursBalances(users.map((user) => user.id)) : null;

  /*
   * Quién tiene biometría USABLE EN ESTE DOMINIO.
   *
   * El booleano `biometricEnabled` del usuario no basta: una credencial vale
   * solo en el dominio donde se registró. Al mudar la app, el perfil decía
   * «Face ID / Huella activos» y por eso no ofrecía registrarla — dejando al
   * usuario sin forma de activarla en el dominio nuevo.
   */
  const withCredential = new Set(
    (
      team ? await prisma.webAuthnCredential.findMany({
        where: { userId: { in: users.map((user) => user.id) }, rpId: RP_ID },
        select: { userId: true }
      }) : []
    ).map((credential) => credential.userId)
  );

  return NextResponse.json({
    // Los saldos de RH (horas, vacaciones, días pagados) son sensibles: solo los
    // ve gerencia o el propio colaborador. Cumpleaños y aniversario (birthDate/
    // hireDate) sí son visibles para todo el equipo (celebraciones).
    users: users.map((user) => {
      const canSeeBalances = team && (manager || user.id === session.userId);
      const days = vacation?.get(user.id);
      const paidBalance = paid?.get(user.id);
      const hoursBalance = hours?.get(user.id);
      return {
        id: user.id, name: user.name, employeeNumber: user.employeeNumber, role: user.role, avatar: user.name.slice(0, 2).toUpperCase(), photoUrl: user.photoUrl, biometricEnabled: withCredential.has(user.id), lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
        birthDate: user.birthDate ? user.birthDate.toISOString().slice(0, 10) : null,
        hireDate: user.hireDate ? user.hireDate.toISOString().slice(0, 10) : null,
        ...(canSeeBalances ? {
          hoursOwed: user.hoursOwed,
          vacationDays: days?.available ?? user.vacationDays,
          vacationBaseline: days?.baseline ?? user.vacationDays,
          vacationEarned: days?.earned ?? 0,
          vacationTaken: days?.taken ?? 0,
          vacationPlanned: days?.planned ?? 0,
          paidDays: user.paidDays,

          /*
           * ⚠️ **Campos NUEVOS, no renombrados.** `paidDays` sigue siendo el
           * saldo BASE tal cual está en la base de datos, porque es lo que
           * precargan los formularios de Equipo. Cambiarle el significado a
           * «disponible» haría que al guardar esa fila se escribiera el saldo
           * ya calculado como si fuera la base, y lo ganado y lo tomado se
           * contarían dos veces. Es exactamente el fallo que arrastra
           * `vacationDays`, y no se replica aquí.
           *
           * `paidDaysBalances` ya se calculaba arriba y se tiraba: el resultado
           * no llegaba a ninguna pantalla.
           */
          paidAvailable: paidBalance?.available ?? user.paidDays,
          paidBaseline: paidBalance?.baseline ?? user.paidDays,
          paidEarned: paidBalance?.earned ?? 0,
          paidTaken: paidBalance?.taken ?? 0,
          paidPlanned: paidBalance?.planned ?? 0,

          /*
           * ⚠️ El banco de horas va en MINUTOS, no en horas. `User.hoursOwed`
           * es un Float en horas y `hoursBalances` lo multiplica por 60 para
           * poder sumarle los minutos de cada día de asistencia. Mandar las dos
           * unidades con el mismo nombre es la receta para un saldo 60 veces
           * mayor, así que el nombre lo dice.
           */
          hoursBalanceMinutes: hoursBalance?.balance ?? Math.round(user.hoursOwed * 60),
          hoursAdjustmentMinutes: hoursBalance?.adjustment ?? Math.round(user.hoursOwed * 60),
          hoursEarnedMinutes: hoursBalance?.earned ?? 0,
          hoursSpentMinutes: hoursBalance?.spent ?? 0
        } : {}),
        active: user.active,
        checklistOnly: user.checklistOnly,
        isSeasonal: user.isSeasonal
      };
    }),
    kpis: kpis.map(toKpiPayload),
    dashboardDaily,
    plans: plans.map((plan) => ({ id: plan.id, userId: plan.userId, date: plan.date.toISOString().slice(0, 10), dailyGoal: Number(plan.dailyGoal), focus: plan.focus, message: plan.message, published: plan.publishedAt !== null, activities: plan.activities.map((activity) => ({ id: activity.id, title: activity.title, completed: activity.completed, autoKey: activity.autoKey })) })),
    pendings: [...pendings, ...history.slice(0, HISTORY_SIZE)].map(serializePending),
    ...(scope === "pendings" ? { nextPendingCursor: history.length > HISTORY_SIZE ? history[HISTORY_SIZE - 1].id : null } : {}),
    logEntries: logEntries.map((entry, index) => ({ id: entry.id, date: entry.createdAt.toISOString(), authorId: entry.authorId, category: entry.category, description: entry.description, evidenceUrl: signedLogEvidence[index] })),
    announcements: announcements.map((announcement, index) => ({ id: announcement.id, title: announcement.title, body: announcement.body, imageUrl: signedAnnouncementImages[index], authorId: announcement.authorId, date: announcement.createdAt.toISOString().slice(0, 10), readBy: announcement.reads.map((read) => read.userId), reactions: announcement.reactions.map((reaction) => ({ emoji: reaction.emoji, userId: reaction.userId })) })),
    // date + status: la fuente de verdad de quién trabaja cada día es el archivo
    // de Horarios. Sin estos campos, las pantallas tenían que adivinarlo por la
    // meta del RDV (otro archivo), y al reasignar un turno se contradecían.
    schedules: schedules.map((shift) => ({ id: shift.id, userId: shift.userId, date: shift.date.toISOString().slice(0, 10), status: shift.status, day: shift.day, start: shift.startTime ?? shift.statusRaw ?? shift.status, end: shift.endTime ?? "", zone: shift.zone ?? "" })),
    evidences: evidences.map((evidence, index) => ({ id: evidence.id, storeId: evidence.storeId, uploadedById: evidence.uploadedById, pendingId: evidence.pendingId, logEntryId: evidence.logEntryId, taskId: evidence.taskId, url: signedEvidenceUrls[index] ?? evidence.url, fileName: evidence.fileName, mimeType: evidence.mimeType, note: evidence.note, createdAt: evidence.createdAt.toISOString() })),
    commissionBasis: commissionStore?.commissionBasis ?? "MINIMO",
    // `payoutType` y los importes fijos viajan siempre: sin ellos un bracket de
    // importe fijo llega como un porcentaje de 0 y paga cero a quien cumplio.
    commissionRules: commissionRules.map((rule) => ({ id: rule.id, storeId: rule.storeId, role: rule.role, minSales: Number(rule.minSales), maxSales: rule.maxSales === null ? null : Number(rule.maxSales), minAchievement: Number(rule.minAchievement), maxAchievement: rule.maxAchievement === null ? null : Number(rule.maxAchievement), commissionPercent: Number(rule.commissionPercent), active: rule.active, payoutType: rule.payoutType, fixedAmount: rule.fixedAmount === null ? null : Number(rule.fixedAmount), fixedAmountHigh: rule.fixedAmountHigh === null ? null : Number(rule.fixedAmountHigh) }))
  }, { headers: { "Cache-Control": "private, no-store" } });
}
