import { hasIndividualCapture } from "@/lib/sales-capture";
import { NextResponse } from "next/server";
import { cambiosPorDia } from "@/lib/cambios-turno";
import { dashboardDateKey, dashboardDateRange } from "@/lib/dashboard-kpi";
import { progressPercent, shiftSummary } from "@/lib/my-day";
import { prisma } from "@/lib/prisma";
import { origenDeLaVenta } from "@/lib/origen-venta-consulta";
import { signR2Url } from "@/lib/r2";
import { avisosVigentes } from "@/lib/promociones-vigentes";
import type { Session } from "@/lib/session";
import { PERSON_WHERE } from "@/lib/store-people";
import { enTurnoHoy, resumirTienda } from "@/lib/venta-de-tienda";
import { mergeWithDefaults, outfitFor, type UniformDay, type UniformVariant } from "@/lib/uniforms";
import { retailMonthBoundsFor } from "@/lib/report-deadlines";

export type DispositivoMiDia = {
  installationId: string;
  profile: string;
  appVersion: string;
};

/**
 * La misma jornada para la APK y para la PWA instalada.
 *
 * La autenticación se resuelve en cada ruta: la APK demuestra posesión de su
 * llave registrada y la PWA usa su sesión. Las operaciones que exigen firma del
 * dispositivo no se anuncian como disponibles en la PWA.
 */
export async function respuestaMiDia(
  session: Session,
  device: DispositivoMiDia,
  accionesNativas: boolean
): Promise<NextResponse> {
  if (session.checklistOnly) {
    return NextResponse.json({ error: "El kiosco abre directamente el checklist." }, { status: 403 });
  }

  const date = dashboardDateKey();
  const range = dashboardDateRange(date);
  const day = new Date(`${date}T00:00:00.000Z`);
  const manager = session.role === "GERENTE" || session.role === "SUBGERENTE" || session.platformAdmin;

  /*
   * ⚠️ El mes de los Kudos es el RETAIL, no el natural. Es el mismo criterio que
   * usa todo lo demás de la app --y mezclarlos ya costó una prima dominical de
   * más por persona en agosto.
   */
  const mesRetail = retailMonthBoundsFor(day);
  // Los sellos de Kudos son instantes. Las fechas retail representan el día
  // de tienda en Monterrey (UTC−6), incluido el último sábado completo.
  const medianoche = (d: Date) => new Date(`${d.toISOString().slice(0, 10)}T00:00:00-06:00`);
  const kudosDelMes = {
    storeId: session.storeId, toUserId: session.userId,
    createdAt: { gte: medianoche(mesRetail.start), lt: medianoche(new Date(mesRetail.end.getTime() + 86_400_000)) }
  };
  const abiertos = {
    storeId: session.storeId, ownerId: session.userId,
    status: { in: ["PENDIENTE", "EN_PROCESO"] as ("PENDIENTE" | "EN_PROCESO")[] }
  };

  const [user, store, shift, turnosQueSiguen, attendance, kpi, filasDeTienda, horariosDeHoy, plan, pendings, announcements, uniformRows, corrections, unreadNotifications, pendingCorrections, kudos, recibidosMes, openPendings, unreadAnnouncements, origenVenta] = await Promise.all([
    prisma.user.findFirst({
      where: { id: session.userId, storeId: session.storeId, active: true },
      select: { id: true, name: true, role: true, photoUrl: true, uniformVariant: true, hasSalesTarget: true }
    }),
    prisma.store.findUnique({ where: { id: session.storeId }, select: { name: true } }),
    prisma.schedule.findUnique({
      where: { userId_date: { userId: session.userId, date: day } },
      select: { status: true, startTime: true, endTime: true, zone: true }
    }),
    /*
     * Los TRES turnos que siguen. Es otra consulta, pero por el mismo índice
     * que la de arriba, así que no cuesta nada -- y contesta la pregunta que se
     * hace al final del día: ¿entro mañana, y a qué hora?
     */
    prisma.schedule.findMany({
      where: { userId: session.userId, date: { gt: day, lte: new Date(day.getTime() + 3 * 86_400_000) } },
      select: { date: true, status: true, startTime: true, endTime: true }
    }),
    prisma.attendance.findUnique({
      where: { userId_date: { userId: session.userId, date: day } },
      select: { status: true, expectedAt: true, arrivedAt: true, expectedLeaveAt: true, leftAt: true, minutesLate: true }
    }),
    prisma.kpi.findFirst({
      where: { storeId: session.storeId, userId: session.userId, date: { gte: range.start, lt: range.end } },
      orderBy: { updatedAt: "desc" },
      select: { salesCapturedAt: true, traffic: true, dailyGoal: true, dailySales: true, transactions: true, pieces: true }
    }),
    /*
     * La venta de la TIENDA, solo para gerencia.
     *
     * ⚠️ El candado va AQUÍ, en la consulta, no al pintar. Trayéndola siempre y
     * escondiéndola en la pantalla, la venta de la tienda viajaría dentro de la
     * respuesta que recibe un asesor: la regla de roles dice que no ve ventas ni
     * metas que no sean las suyas, y eso incluye la respuesta, no solo el píxel.
     *
     * ⚠️ `PERSON_WHERE` y no `storeId` a secas: el celular de la tienda está
     * dado de alta con rol ASESOR, y sin ese filtro entra en la lista como
     * alguien que no vendió nada. Ya se coló en doce consultas por eso mismo.
     *
     * ⚠️ Y son las FILAS, no un `aggregate`: el total de la tarjeta se suma de
     * las mismas filas que enseña debajo. Con dos consultas, un filtro que se
     * toque en una y no en la otra deja el total contradiciendo a su lista.
     */
    manager
      ? prisma.kpi.findMany({
          where: { storeId: session.storeId, date: { gte: range.start, lt: range.end }, user: PERSON_WHERE },
          select: {
            userId: true,
            salesCapturedAt: true,
            traffic: true,
            dailySales: true,
            dailyGoal: true,
            transactions: true,
            pieces: true,
            user: { select: { name: true } }
          }
        })
      : Promise.resolve([]),
    /*
     * El horario de la tienda para HOY, que es lo que decide quién sale en la
     * lista de la tarjeta. Solo para gerencia, igual que las filas de arriba:
     * el reparto de turnos del equipo no tiene por qué viajar en la respuesta
     * de un asesor.
     */
    manager
      ? prisma.schedule.findMany({
          where: { storeId: session.storeId, date: day, user: PERSON_WHERE },
          select: { userId: true, status: true }
        })
      : Promise.resolve([]),
    prisma.dayPlan.findFirst({
      where: {
        storeId: session.storeId,
        userId: session.userId,
        date: { gte: range.start, lt: range.end },
        ...(session.role === "ASESOR" ? { publishedAt: { not: null } } : {})
      },
      include: { activities: { orderBy: { createdAt: "asc" } } },
      orderBy: { updatedAt: "desc" }
    }),
    prisma.pending.findMany({
      where: abiertos,
      orderBy: [{ priority: "desc" }, { dueDate: "asc" }],
      take: 5
    }),
    prisma.announcement.findMany({
      where: { storeId: session.storeId },
      include: { reads: { where: { userId: session.userId }, select: { id: true } } },
      orderBy: { createdAt: "desc" },
      // Más de los cinco que se listan: una promoción larga sigue vigente aunque
      // después se hayan publicado varios avisos. Ver `avisosVigentes`.
      take: 20
    }),
    prisma.uniformDay.findMany({ where: { storeId: session.storeId }, orderBy: { weekday: "asc" } }),
    prisma.attendanceCorrectionRequest.findMany({
      where: { storeId: session.storeId, ...(manager ? {} : { userId: session.userId }) },
      orderBy: { createdAt: "desc" },
      take: manager ? 8 : 4,
      include: { user: { select: { name: true } } }
    }),
    prisma.notification.count({ where: { storeId: session.storeId, userId: session.userId, readAt: null } }),
    manager ? prisma.attendanceCorrectionRequest.count({ where: { storeId: session.storeId, status: "PENDING" } }) : Promise.resolve(0),
    prisma.kudo.findMany({
      where: kudosDelMes,
      select: { emoji: true, message: true, createdAt: true, fromUser: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 1
    }),
    prisma.kudo.count({ where: kudosDelMes }),
    prisma.pending.count({ where: abiertos }),
    prisma.announcement.count({
      where: { storeId: session.storeId, reads: { none: { userId: session.userId } } }
    }),
    origenDeLaVenta(session.storeId, date)
  ]);

  if (!user || !store) return NextResponse.json({ error: "No se encontró tu jornada." }, { status: 404 });

  const inicioSemana = new Date(day.getTime() - day.getUTCDay() * 86_400_000);
  const cambiosTurno = cambiosPorDia(await prisma.cambioTurno.findMany({
    where: { storeId: session.storeId, userId: session.userId,
      date: { gte: day, lt: new Date(inicioSemana.getTime() + 14 * 86_400_000) } },
    orderBy: { id: "asc" }
  }));
  const uniforms: UniformDay[] = mergeWithDefaults(uniformRows.map((row) => ({
    weekday: row.weekday,
    womanTop: row.womanTop,
    womanBottom: row.womanBottom,
    manTop: row.manTop,
    manBottom: row.manBottom,
    note: row.note
  })));
  const uniformDay = uniforms.find((row) => row.weekday === day.getUTCDay()) ?? uniforms[0];
  const uniform = uniformDay ? outfitFor(uniformDay, user.uniformVariant as UniformVariant | null) : null;
  const turnoDe = (dias: number) => {
    const fecha = new Date(day.getTime() + dias * 86_400_000).toISOString().slice(0, 10);
    const fila = turnosQueSiguen.find((turno) => turno.date.toISOString().slice(0, 10) === fecha);
    return { fecha, turno: fila ? { status: fila.status, start: fila.startTime, end: fila.endTime } : null };
  };
  const avisos = announcements.map((announcement) => ({
    id: announcement.id,
    title: announcement.title,
    body: announcement.body,
    date: announcement.createdAt.toISOString(),
    read: announcement.reads.length > 0
  }));
  const imagenDe = new Map(announcements.map((announcement) => [announcement.id, announcement.imageUrl]));
  const promociones = await Promise.all(avisosVigentes(avisos, date).map(async (aviso) => ({
    ...aviso, imageUrl: await signR2Url(imagenDe.get(aviso.id) ?? null)
  })));
  const correctionEvidenceUrls = await Promise.all(corrections.map((correction) => signR2Url(correction.evidenceUrl)));
  const sales = Number(kpi?.dailySales ?? 0);
  const goal = Number(kpi?.dailyGoal ?? plan?.dailyGoal ?? 0);
  const shiftPayload = shift ? { status: shift.status, start: shift.startTime, end: shift.endTime, zone: shift.zone } : null;

  return NextResponse.json({
    date,
    user: { id: user.id, name: user.name, role: user.role, photoUrl: user.photoUrl },
    store: { name: store.name },
    device: { installationId: device.installationId, profile: device.profile, appVersion: device.appVersion },
    shift: shiftPayload ? { ...shiftPayload, summary: shiftSummary(shiftPayload) } : null,
    uniform,
    /*
     * Mañana: si entra o descansa, a qué hora, y qué ropa toca.
     *
     * ⚠️ El uniforme sale de las filas que YA se trajeron --la consulta pide la
     * semana entera y se queda con la de hoy--, así que no cuesta una consulta
     * más. El turno sí es otra, pero por el mismo índice único.
     *
     * ⚠️ Y `null` cuando no hay horario cargado, que NO es lo mismo que
     * descansar: decir «descansas» sobre un horario que nadie ha capturado
     * mandaría a alguien a su casa un día que le tocaba entrar.
     */
    cambiosTurno,
    manana: {
      diaSemana: new Date(day.getTime() + 86_400_000).getUTCDay(),
      turno: turnoDe(1).turno,
      siguientes: [turnoDe(2), turnoDe(3)],
      uniforme: (() => {
        const fila = uniforms.find((row) => row.weekday === new Date(day.getTime() + 86_400_000).getUTCDay());
        return fila ? outfitFor(fila, user.uniformVariant as UniformVariant | null) : null;
      })()
    },
    attendance,
    performance: {
      captured: kpi ? hasIndividualCapture(kpi) : false,
      sales,
      goal,
      progress: progressPercent(sales, goal),
      transactions: kpi?.transactions ?? 0,
      pieces: kpi?.pieces ?? 0
    },
    /*
     * ⚠️ `null` para quien no es gerencia, y también para gerencia cuando
     * NADIE ha capturado todavía. Los dos casos se pintan distinto: el asesor no
     * ve la tarjeta, y gerencia la ve diciendo que aún no hay captura --que no
     * es lo mismo que una tienda con cero vendido--.
     */
    origenVenta: origenVenta?.texto ?? null,
    ...(manager ? { metaTienda: filasDeTienda.reduce((sum, row) => sum + Number(row.dailyGoal), 0) } : {}),
    tienda: resumirTienda(
      filasDeTienda.map((fila) => ({
        userId: fila.userId,
        nombre: fila.user.name,
        capturada: hasIndividualCapture(fila),
        venta: Number(fila.dailySales),
        meta: Number(fila.dailyGoal),
        tickets: fila.transactions,
        piezas: fila.pieces
      })),
      session.userId,
      enTurnoHoy(horariosDeHoy)
    ),
    plan: plan ? {
      id: plan.id,
      focus: plan.focus,
      message: plan.message,
      tasks: plan.activities.map((task) => ({ id: task.id, title: task.title, completed: task.completed }))
    } : null,
    pendings: pendings.map((pending) => ({
      id: pending.id,
      title: pending.title,
      priority: pending.priority,
      status: pending.status,
      dueDate: pending.dueDate.toISOString().slice(0, 10)
    })),
    announcements: avisos.slice(0, 5),
    promociones,
    corrections: corrections.map((correction, index) => ({
      id: correction.id,
      userId: correction.userId,
      userName: correction.user.name,
      date: correction.date.toISOString().slice(0, 10),
      requestedStatus: correction.requestedStatus,
      requestedArrivedAt: correction.requestedArrivedAt,
      requestedLeftAt: correction.requestedLeftAt,
      reason: correction.reason,
      evidenceUrl: correctionEvidenceUrls[index],
      status: correction.status,
      managerNote: correction.managerNote,
      createdAt: correction.createdAt.toISOString()
    })),
    counts: {
      unreadAnnouncements,
      unreadNotifications,
      openPendings,
      pendingCorrections
    },
    /*
     * ⚠️ Solo los RECIBIDOS, y solo lo último. «Mi día» es una pantalla de
     * arranque: una lista entera de reconocimientos la convertiría en otra cosa
     * y empujaría abajo lo que de verdad hay que hacer hoy. El historial
     * completo sigue en `/kudos`.
     */
    kudos: {
      recibidosMes,
      ultimo: kudos[0]
        ? {
            emoji: kudos[0].emoji,
            message: kudos[0].message,
            deQuien: kudos[0].fromUser.name,
            cuando: kudos[0].createdAt.toISOString()
          }
        : null
    },
    capabilities: {
      hasSalesTarget: user.hasSalesTarget,
      canCorrectAttendance: accionesNativas,
      canReviewCorrections: manager && accionesNativas,
      canOpenChecklist: manager,
      canManageDevices: manager && accionesNativas
    }
  }, { headers: { "Cache-Control": "private, no-store" } });
}
