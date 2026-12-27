"use client";

import { NocheDeTienda } from "@/components/campana/NocheDeTienda";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BellRing,
  Boxes,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronRight,
  CloudUpload,
  Clock3,
  ExternalLink,
  ListTodo,
  RefreshCw,
  ShieldCheck,
  Shirt,
  Target,
  UsersRound,
  WifiOff
} from "lucide-react";
import { AppFrame, AppHeader, Button, Card, ProgressBar } from "@/components/ui";
import { Manana, type MananaDatos } from "@/components/my-day/pwa/MananaPwa";
import { PromocionesVigentes, type PromocionVigente } from "@/components/my-day/PromocionesVigentes";
import { TuMes } from "@/components/my-day/TuMes";
import { noteLoginBounce, clearLoginBounces } from "@/lib/session-loop";
import { AccesoAConteos } from "@/components/home/AccesoAConteos";
import { ResumenDelDia } from "@/components/my-day/pwa/ResumenDelDiaPwa";
import { ClimaIntro } from "@/components/my-day/ClimaIntro";
import { CambiosHorario } from "@/components/my-day/CambiosHorario";
import { OrigenDeVenta } from "@/components/my-day/OrigenDeVenta";
import { TarjetaTienda } from "@/components/my-day/pwa/TarjetaTiendaPwa";
import { EntradaWrapped } from "@/components/wrapped/EntradaWrapped";
import { BandaCampana } from "@/components/campana/BandaCampana";
import { TuOpinion } from "@/components/feedback/TuOpinion";
import { BuenFinBanner } from "@/components/campana/BuenFinBanner";
import type { VentaDeTienda } from "@/lib/venta-de-tienda";
import type { Clima } from "@/lib/clima";
import type { CambioDelDia } from "@/lib/cambios-turno";
import { getSession } from "@/lib/auth";
import { sesionGuardada } from "@/lib/copias-locales";
import { jornadaDeHoy } from "@/lib/jornada-guardada";
import { dashboardDateKey } from "@/lib/dashboard-kpi";
import { compressImage } from "@/lib/image-compress";
import { money } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { attendanceLabel, correctionStatusLabel } from "@/lib/my-day";
import { SinRed, nativeDeviceFetch, registerNativeDevice } from "@/lib/native-device-client";
import { encolar } from "@/lib/cola-envio";
import { calendarioClarvexNativo, enContenedorNativo } from "@/lib/puente-nativo";
import { AppSelect } from "@/components/forms";
import { leerJson } from "@/lib/respuesta-api";

type Correction = {
  id: string;
  userId: string;
  userName: string;
  date: string;
  requestedStatus: string;
  requestedArrivedAt: string | null;
  requestedLeftAt: string | null;
  reason: string;
  evidenceUrl: string | null;
  status: string;
  managerNote: string | null;
  createdAt: string;
};

type MyDay = {
  date: string;
  user: { id: string; name: string; role: string; photoUrl: string | null };
  store: { name: string };
  device: { installationId: string; profile: string; appVersion: string };
  shift: { status: string; start: string | null; end: string | null; zone: string | null; summary: string } | null;
  uniform: { top: string; bottom: string; note: string | null } | null;
  /** Lo de mañana: ver `components/my-day/Manana.tsx`. */
  cambiosTurno?: CambioDelDia[];
  manana?: MananaDatos | null;
  attendance: {
    status: "ON_TIME" | "LATE" | "ABSENT" | "EXCUSED" | "REST" | "VACATION" | "PAID_DAY" | "INVENTORY";
    expectedAt: string | null;
    arrivedAt: string | null;
    expectedLeaveAt: string | null;
    leftAt: string | null;
    minutesLate: number;
  } | null;
  performance: { captured?: boolean; sales: number; goal: number; progress: number; transactions: number; pieces: number };
  /**
   * La venta de la TIENDA. `null` para quien no es gerencia --el servidor ni la
   * consulta-- y también para gerencia cuando nadie ha capturado todavía; el rol
   * es lo único que separa los dos casos. Ver `lib/venta-de-tienda.ts`.
   */
  tienda?: VentaDeTienda | null;
  metaTienda?: number;
  /** De dónde salió la venta y a qué hora, ya redactado. Ver `lib/origen-venta.ts`. */
  origenVenta?: string | null;
  plan: { id: string; focus: string; message: string; tasks: Array<{ id: string; title: string; completed: boolean }> } | null;
  pendings: Array<{ id: string; title: string; priority: string; status: string; dueDate: string }>;
  announcements: Array<{ id: string; title: string; body: string; date: string; read: boolean }>;
  /** Lo que sigue vigente, para confirmarlo aquí mismo. Ver `lib/promociones-vigentes.ts`. */
  promociones?: PromocionVigente[];
  corrections: Correction[];
  counts: { unreadAnnouncements: number; unreadNotifications: number; openPendings: number; pendingCorrections: number };
  /** Reconocimiento recibido en el mes retail. Solo lo último; el resto en `/kudos`. */
  kudos?: { recibidosMes: number; ultimo: { emoji: string; message: string | null; deQuien: string; cuando: string } | null };
  capabilities: { hasSalesTarget?: boolean; canCorrectAttendance: boolean; canReviewCorrections: boolean; canOpenChecklist: boolean; canManageDevices: boolean };
};

type CorrectionDraft = {
  date: string;
  requestedStatus: string;
  requestedArrivedAt: string;
  requestedLeftAt: string;
  reason: string;
  evidence: File | null;
};

const CACHE_PREFIX = "clarvex-my-day-v1:";

function readCache(userId: string): MyDay | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + userId);
    return raw ? JSON.parse(raw) as MyDay : null;
  } catch {
    return null;
  }
}

function writeCache(data: MyDay) {
  try { localStorage.setItem(CACHE_PREFIX + data.user.id, JSON.stringify(data)); } catch { /* caché opcional */ }
}

function shortDate(date: string): string {
  return new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(`${date}T12:00:00.000Z`));
}

function blobBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("No se pudo leer la evidencia."));
    reader.readAsDataURL(blob);
  });
}

export default function MyDayPage() {
  const router = useRouter();
  const [data, setData] = useState<MyDay | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [guardada, setGuardada] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  /*
   * La tienda puede tener KPIs apagados, y entonces ese acceso no se ofrece.
   * Se asume ENCENDIDO hasta saber lo contrario: si la sesión tarda o falla, un
   * acceso de más es mejor que ver la rejilla reacomodarse sola al cargar.
   * Es el mismo criterio de la barra inferior.
   */
  const [hasSalesTarget, setHasSalesTarget] = useState(true);
  /*
   * El clima y su bienvenida.
   *
   * ⚠️ Se pide APARTE de la jornada y nunca se espera por él. Es un adorno: si
   * tarda o falla, «Mi día» abre igual y la entrada sencillamente no se monta.
   * Mezclarlo con la carga principal convertiría un servicio gratuito ajeno en
   * un requisito para ver tu turno.
   */
  const [clima, setClima] = useState<Clima | null>(null);
  const [ciudad, setCiudad] = useState("");
  const [introPendiente, setIntroPendiente] = useState(true);
  const [showCorrection, setShowCorrection] = useState(false);
  const [sending, setSending] = useState(false);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [draft, setDraft] = useState<CorrectionDraft>({
    date: "",
    requestedStatus: "ON_TIME",
    requestedArrivedAt: "",
    requestedLeftAt: "",
    reason: "",
    evidence: null
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    // Lo último de HOY se enseña de inmediato y se pone al día por detrás.
    const conocida = sesionGuardada();
    const previa = conocida ? readCache(conocida.id) : null;
    if (previa?.date === dashboardDateKey()) setData((actual) => actual ?? previa);
    try {
      const session = await getSession();
      if (!session) { noteLoginBounce("mi-dia"); router.replace("/login"); return; }
      clearLoginBounces();
      setHasSalesTarget(session.hasSalesTarget !== false);
      const nativa = enContenedorNativo();
      if (nativa) await registerNativeDevice(session.checklistOnly ? "KIOSK" : "PERSONAL");
      const response = nativa
        ? await nativeDeviceFetch("/api/app/native/my-day")
        : await fetch("/api/mi-dia", { cache: "no-store" });
      const payload = await leerJson(response) as MyDay & { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "No se pudo cargar tu jornada.");
      setData(payload);
      writeCache(payload);
      setOffline(false);
      setDraft({
        date: payload.date,
        requestedStatus: payload.attendance?.status ?? "ON_TIME",
        requestedArrivedAt: payload.attendance?.arrivedAt ?? payload.shift?.start ?? "",
        requestedLeftAt: payload.attendance?.leftAt ?? payload.shift?.end ?? "",
        reason: "",
        evidence: null
      });
    } catch (loadError) {
      const session = await getSession().catch(() => null);
      const cached = session ? readCache(session.id) : null;
      if (cached && session) {
        setHasSalesTarget(session.hasSalesTarget !== false);
        setData(jornadaDeHoy(cached, dashboardDateKey()));
        setGuardada(cached.date);
        setOffline(true);
      } else {
        setError(loadError instanceof Error ? loadError.message : "No se pudo cargar tu jornada.");
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  /*
   * ⚠️ Sin `.catch` esto tumbaría la pantalla entera por un adorno. El endpoint
   * ya contesta `{ clima: null }` en vez de fallar, pero el teléfono sin datos
   * hace que el propio `fetch` reviente, y esa es la situación NORMAL en una
   * tienda con mala señal.
   */
  useEffect(() => {
    let vigente = true;
    fetch("/api/clima", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() as Promise<{ clima: Clima | null; ciudad: string }> : null))
      .then((payload) => {
        if (!vigente || !payload?.clima) return;
        setClima(payload.clima);
        setCiudad(payload.ciudad);
      })
      .catch(() => undefined);
    return () => { vigente = false; };
  }, []);

  useEffect(() => {
    if (!data) return;
    const section = new URLSearchParams(window.location.search).get("seccion");
    if (!section || !["jornada", "asistencia", "correcciones"].includes(section)) return;
    const timer = window.setTimeout(() => {
      document.getElementById(`mi-dia-${section}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [data]);

  const nextAction = useMemo(() => {
    const task = data?.plan?.tasks.find((item) => !item.completed);
    if (task) return { label: task.title, href: "/plan", detail: "Siguiente tarea de tu plan" };
    const pending = data?.pendings[0];
    if (pending) return { label: pending.title, href: `/pendientes`, detail: "Pendiente por resolver" };
    // Los vigentes ya tienen su tarjeta arriba: aquí saldrían dos veces.
    const conTarjeta = new Set(data?.promociones?.map((aviso) => aviso.id));
    const announcement = data?.announcements.find((item) => !item.read && !conTarjeta.has(item.id));
    if (announcement) return { label: announcement.title, href: "/comunicados", detail: "Comunicado por leer" };
    return { label: "Tu jornada está al día", href: "/mi-dia", detail: "No hay acciones urgentes" };
  }, [data]);

  function marcarLeido(id: string) {
    setData((actual) => actual && {
      ...actual,
      promociones: actual.promociones?.map((aviso) => aviso.id === id ? { ...aviso, read: true } : aviso),
      announcements: actual.announcements.map((aviso) => aviso.id === id ? { ...aviso, read: true } : aviso),
      counts: { ...actual.counts, unreadAnnouncements: Math.max(0, actual.counts.unreadAnnouncements - 1) }
    });
  }

  async function addCalendar() {
    if (!data?.shift?.start || !data.shift.end) return;
    const plugin = calendarioClarvexNativo();
    if (!plugin) { setError("Esta versión no incluye acceso al calendario."); return; }
    try {
      await plugin.agregarEvento({
        title: `Turno · ${data.store.name}`,
        date: data.date,
        start: data.shift.start,
        end: data.shift.end,
        location: data.store.name,
        notes: data.shift.zone ? `Zona: ${data.shift.zone}` : "Turno de Clarvex"
      });
      haptic("success");
    } catch {
      setError("No se pudo abrir el calendario.");
    }
  }

  async function submitCorrection(event: React.FormEvent) {
    event.preventDefault();
    if (!data) return;
    setSending(true);
    setError("");
    try {
      let evidence: { data: string; mimeType: "image/jpeg" | "image/png" | "image/webp"; name: string } | undefined;
      if (draft.evidence) {
        const compressed = await compressImage(draft.evidence, 1800, 0.8);
        const mimeType = (compressed.type || draft.evidence.type) as "image/jpeg" | "image/png" | "image/webp";
        evidence = { data: await blobBase64(compressed), mimeType, name: draft.evidence.name };
      }
      const body = JSON.stringify({
        date: draft.date,
        requestedStatus: draft.requestedStatus,
        requestedArrivedAt: draft.requestedArrivedAt || null,
        requestedLeftAt: draft.requestedLeftAt || null,
        reason: draft.reason,
        ...(evidence ? { evidence } : {})
      });
      let response: Response;
      try {
        response = await nativeDeviceFetch("/api/app/native/attendance-corrections", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body
        });
      } catch (fallo) {
        /*
         * ⚠️ Sin red esta operación NO se puede firmar: la firma lleva un reto
         * de un solo uso que hay que pedirle al servidor, y vale dos minutos.
         * Se guarda el cuerpo y la cola pide reto y FIRMA al enviarla, que es
         * cuando el aparato de verdad prueba posesión.
         */
        if (!(fallo instanceof SinRed)) throw fallo;
        const encolada = await encolar({
          ruta: "/api/app/native/attendance-corrections",
          etiqueta: `Corrección del ${draft.date}`,
          campos: [],
          json: body,
          firmado: true
        });
        haptic(encolada ? "success" : "error");
        if (encolada) {
          setShowCorrection(false);
          setAviso("Sin conexión: la solicitud quedó guardada y se envía sola al volver la señal.");
        } else {
          setError("Sin conexión y sin sitio para guardar la solicitud. Inténtalo otra vez.");
        }
        return;
      }
      const payload = await leerJson(response) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "No se pudo enviar la solicitud.");
      haptic("success");
      setShowCorrection(false);
      setAviso("");
      await load();
    } catch (submitError) {
      haptic("error");
      setError(submitError instanceof Error ? submitError.message : "No se pudo enviar la solicitud.");
    } finally {
      setSending(false);
    }
  }

  async function reviewCorrection(id: string, action: "APPROVE" | "REJECT") {
    setReviewing(id);
    setError("");
    try {
      const response = await nativeDeviceFetch("/api/app/native/attendance-corrections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: id, action })
      });
      const payload = await leerJson(response) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "No se pudo resolver la solicitud.");
      haptic("success");
      await load();
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : "No se pudo resolver la solicitud.");
    } finally {
      setReviewing(null);
    }
  }

  if (loading && !data) {
    return (
      <>
        <AppHeader title="Mi día" subtitle="Preparando tu jornada" />
        <AppFrame>
          <div className="animate-pulse space-y-3">
            <div className="h-40 rounded-2xl bg-panel" />
            <div className="h-24 rounded-2xl bg-panel" />
            <div className="h-52 rounded-2xl bg-panel" />
          </div>
        </AppFrame>
      </>
    );
  }

  if (!data) {
    return (
      <>
        <AppHeader title="Mi día" subtitle="No pudimos abrir tu jornada" />
        <AppFrame>
          <Card className="mt-4 p-5 text-center">
            <AlertCircle className="mx-auto text-orchid" />
            <p className="mt-3 text-sm font-semibold text-ink">{error || "No hay información disponible."}</p>
            <Button onClick={() => void load()} variant="primary" className="mt-4 w-full" icon={<RefreshCw size={17} />}>Reintentar</Button>
          </Card>
        </AppFrame>
      </>
    );
  }

  const firstName = data.user.name.split(" ")[0];
  const showSales = hasSalesTarget && data.capabilities.hasSalesTarget !== false;
  const openTasks = data.plan?.tasks.filter((task) => !task.completed) ?? [];
  const ownCorrections = data.corrections.filter((item) => item.userId === data.user.id);
  const reviewCorrections = data.capabilities.canReviewCorrections
    ? data.corrections.filter((item) => item.status === "PENDING" && item.userId !== data.user.id)
    : [];
  const calendarAvailable = Boolean(data.shift?.start && data.shift.end && calendarioClarvexNativo());

  return (
    /*
      La paleta ya NO se declara aquí: la marca `app/layout.tsx` en el `<html>`
      para toda la APK. Acotada a esta pantalla se cortaba al navegar --una en
      papel y la siguiente en la de antes--, que se ve peor que no cambiarla.
    */
    <>
      <AppHeader
        title="Mi día"
        subtitle={`${data.store.name} · ${shortDate(data.date)}`}
        avatar={data.user.name.slice(0, 2)}
        photoUrl={data.user.photoUrl}
        profileName={data.user.name}
      />
      <AppFrame>
        {offline ? (
          <div className="mb-3 flex items-center gap-2 rounded-xl bg-ember/10 px-3 py-2 text-xs font-semibold text-ember">
            <WifiOff size={15} /> {guardada === data.date ? "Mostrando la última jornada guardada." : `Sin señal desde el ${shortDate(guardada)}. La venta de hoy aparece al volver.`}
          </div>
        ) : null}
        {error ? (
          <div className="mb-3 flex items-start gap-2 rounded-xl bg-orchid/10 px-3 py-2 text-xs font-semibold text-orchid">
            <AlertCircle size={15} className="mt-0.5 shrink-0" /> {error}
          </div>
        ) : null}
        {aviso ? (
          <div className="mb-3 flex items-start gap-2 rounded-xl bg-sky/10 px-3 py-2 text-xs font-semibold text-sky">
            <CloudUpload size={15} className="mt-0.5 shrink-0" /> {aviso}
          </div>
        ) : null}

        {!showSales && <NocheDeTienda nombre={firstName} />}
        {showSales ? <ResumenDelDia
          nombre={firstName}
          fechaVenta={offline ? undefined : data.date}
          shift={data.shift}
          attendance={data.attendance}
          performance={data.performance}
          uniform={data.uniform}
          clima={clima}
          intro={clima && introPendiente ? <ClimaIntro clima={clima} ciudad={ciudad} onTerminar={() => setIntroPendiente(false)} /> : null}
        /> : <AccesoAConteos />}
        {/* Gerencia lo ve dentro de la tarjeta de la tienda. */}
        {showSales && !data.capabilities.canOpenChecklist && <OrigenDeVenta texto={data.origenVenta} className="mt-2" />}

        <PromocionesVigentes userId={data.user.id} avisos={data.promociones} onLeido={marcarLeido} />
        {showSales ? <TuMes /> : null}
        <Manana datos={data.manana} />

        <section className="mt-4" aria-labelledby="mi-dia-accesos">
          <h2 id="mi-dia-accesos" className="titulo-accesos text-lg font-semibold tracking-tight text-ink">Accesos rápidos</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Quick href="/horarios" icon={<CalendarDays size={18} />} label="Horarios" detail={data.shift?.summary ?? "Consultar"} />
            <Quick href="/pendientes" icon={<ListTodo size={18} />} label="Pendientes" detail={`${data.counts.openPendings} abiertos`} />
            <Quick href="/comunicados" icon={<BellRing size={18} />} label="Comunicados" detail={`${data.counts.unreadAnnouncements} sin leer`} />
            <Quick href="/conteos" icon={<Boxes size={18} />} label="Conteos" detail="Inventario y marbetes" />
          </div>
        </section>

        <section className="mt-4" aria-labelledby="mi-dia-pendientes">
          <div className="flex items-end justify-between">
            <h2 id="mi-dia-pendientes" className="text-lg font-semibold tracking-tight text-ink">Pendientes</h2>
            <Link href="/pendientes" className="min-h-11 px-2 py-3 text-xs font-semibold text-volt">Ver todos</Link>
          </div>
          <div className="divide-y divide-line rounded-2xl border border-line bg-card px-4 shadow-[0_3px_12px_rgb(24_20_40/0.04)]">
            {data.pendings.length ? data.pendings.slice(0, 3).map((pending) => (
              <Link key={pending.id} href="/pendientes" className="tappable flex min-h-16 items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{pending.title}</span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {pending.priority === "CRITICA" ? "Prioridad crítica · " : pending.priority === "ALTA" ? "Prioridad alta · " : ""}
                    Vence el {shortDate(pending.dueDate)}
                  </span>
                </span>
                <ChevronRight size={17} className="shrink-0 text-muted" />
              </Link>
            )) : (
              <Link href={nextAction.href} className="tappable flex min-h-16 items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{nextAction.label}</span>
                  <span className="mt-0.5 block text-xs text-muted">{nextAction.detail}</span>
                </span>
                <ChevronRight size={17} className="shrink-0 text-muted" />
              </Link>
            )}
          </div>
        </section>

        <TarjetaTienda origen={data.origenVenta} meta={data.metaTienda} datos={data.tienda ?? null} esGerencia={data.capabilities.canOpenChecklist} />
        <BuenFinBanner />
        <TuOpinion />
        <EntradaWrapped />
        <BandaCampana />

        <section id="mi-dia-jornada" className="mt-6 scroll-mt-24">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-ink">Jornada</h2>
              <p className="text-xs text-muted">Horario, uniforme y asistencia</p>
            </div>
            {calendarAvailable ? (
              <button type="button" onClick={() => void addCalendar()} className="tappable flex min-h-11 items-center gap-1.5 rounded-full bg-panel px-3 text-xs font-semibold text-ink">
                <CalendarPlus size={16} /> Calendario
              </button>
            ) : null}
          </div>
          <div className="mt-3 divide-y divide-line rounded-2xl bg-card px-4 shadow-[0_8px_22px_rgb(20_21_26/0.07)]">
            <div id="mi-dia-asistencia" className="flex min-h-16 scroll-mt-24 items-center gap-3 py-3">
              <Clock3 size={19} className="shrink-0 text-volt" />
              <div className="min-w-0 flex-1"><p className="text-xs text-muted">Turno</p><p className="text-sm font-semibold text-ink">{data.shift?.summary ?? "Sin horario"}</p></div>
            </div>
            <Link href="/uniformes" className="tappable flex min-h-16 items-center gap-3 py-3">
              <Shirt size={19} className="shrink-0 text-volt" />
              <div className="min-w-0 flex-1"><p className="text-xs text-muted">Uniforme</p><p className="text-sm font-semibold text-ink">{data.uniform ? `${data.uniform.top} · ${data.uniform.bottom}` : "Sin configuración"}</p></div>
              <ChevronRight size={17} className="text-muted" />
            </Link>
            <div className="flex min-h-16 items-center gap-3 py-3">
              <ShieldCheck size={19} className="shrink-0 text-volt" />
              <div className="min-w-0 flex-1"><p className="text-xs text-muted">Asistencia</p><p className="text-sm font-semibold text-ink">{attendanceLabel(data.attendance)}</p></div>
              {data.capabilities.canCorrectAttendance ? (
                <button type="button" onClick={() => setShowCorrection((value) => !value)} className="min-h-11 rounded-full px-3 text-xs font-semibold text-volt">Corregir</button>
              ) : null}
            </div>
          </div>
        </section>

        {data.capabilities.canOpenChecklist || data.capabilities.canManageDevices ? (
          <div className="mt-3 flex flex-wrap gap-2 px-1" aria-label="Herramientas de gerencia">
            {data.capabilities.canOpenChecklist ? (
              <Link href="/checklist" className="tappable inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-card px-4 text-xs font-semibold text-ink">
                <Check size={15} className="text-volt" /> Checklist
              </Link>
            ) : null}
            {data.capabilities.canManageDevices ? (
              <Link href="/dispositivos" className="tappable inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-card px-4 text-xs font-semibold text-ink">
                <UsersRound size={15} className="text-volt" /> Dispositivos
              </Link>
            ) : null}
          </div>
        ) : null}

        {showCorrection ? (
          <form onSubmit={submitCorrection} className="mt-3 rounded-2xl bg-card p-4 shadow-[0_8px_22px_rgb(20_21_26/0.07)]">
            <h3 className="text-base font-semibold text-ink">Solicitar corrección</h3>
            <p className="mt-1 text-xs leading-5 text-muted">Gerencia revisará el cambio antes de modificar tu asistencia.</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="col-span-2 text-xs font-semibold text-muted">Fecha<input type="date" required value={draft.date} onChange={(event) => setDraft((current) => ({ ...current, date: event.target.value }))} className="mt-1 min-h-12 w-full rounded-xl border border-line bg-panel px-3 text-sm text-ink" /></label>
              {/*
                Ocho estados: demasiados para pastillas --serian cuatro
                renglones dentro de un formulario que ya tiene seis campos--,
                asi que va la hoja inferior.
              */}
              <div className="col-span-2">
                <AppSelect
                  label="Estado"
                  value={draft.requestedStatus}
                  onChange={(valor) => setDraft((current) => ({ ...current, requestedStatus: valor }))}
                  options={[
                    { value: "ON_TIME", label: "A tiempo" },
                    { value: "LATE", label: "Retardo" },
                    { value: "ABSENT", label: "Ausencia" },
                    { value: "EXCUSED", label: "Justificada" },
                    { value: "REST", label: "Descanso" },
                    { value: "VACATION", label: "Vacaciones" },
                    { value: "PAID_DAY", label: "Pago de día" },
                    { value: "INVENTORY", label: "Inventario" }
                  ]}
                />
              </div>
              <label className="text-xs font-semibold text-muted">Entrada<input type="time" value={draft.requestedArrivedAt} onChange={(event) => setDraft((current) => ({ ...current, requestedArrivedAt: event.target.value }))} className="mt-1 min-h-12 w-full rounded-xl border border-line bg-panel px-3 text-sm text-ink" /></label>
              <label className="text-xs font-semibold text-muted">Salida<input type="time" value={draft.requestedLeftAt} onChange={(event) => setDraft((current) => ({ ...current, requestedLeftAt: event.target.value }))} className="mt-1 min-h-12 w-full rounded-xl border border-line bg-panel px-3 text-sm text-ink" /></label>
              <label className="col-span-2 text-xs font-semibold text-muted">Motivo<textarea required minLength={8} maxLength={500} value={draft.reason} onChange={(event) => setDraft((current) => ({ ...current, reason: event.target.value }))} placeholder="Explica qué dato debe corregirse" className="mt-1 min-h-24 w-full resize-none rounded-xl border border-line bg-panel px-3 py-3 text-sm text-ink" /></label>
              <label className="col-span-2 text-xs font-semibold text-muted">Evidencia opcional<input type="file" accept="image/*" capture="environment" onChange={(event) => setDraft((current) => ({ ...current, evidence: event.target.files?.[0] ?? null }))} className="mt-1 block min-h-12 w-full rounded-xl border border-line bg-panel px-3 py-2 text-xs text-ink file:mr-2 file:rounded-full file:border-0 file:bg-volt file:px-3 file:py-1.5 file:font-semibold file:text-white" /></label>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2"><Button type="button" variant="ghost" onClick={() => setShowCorrection(false)}>Cancelar</Button><Button type="submit" variant="primary" loading={sending}>Enviar</Button></div>
          </form>
        ) : null}

        <section className="mt-6">
          <div className="flex items-end justify-between">
            <div><h2 className="text-lg font-semibold tracking-tight text-ink">Plan de hoy</h2><p className="text-xs text-muted">{openTasks.length ? `${openTasks.length} por completar` : "Todo en orden"}</p></div>
            <Link href="/plan" className="min-h-11 px-2 py-3 text-xs font-semibold text-volt">Ver plan</Link>
          </div>
          <div className="mt-2 divide-y divide-line">
            {data.plan?.tasks.length ? data.plan.tasks.slice(0, 5).map((task) => (
              <Link key={task.id} href="/plan" className="tappable flex min-h-14 items-center gap-3 py-2">
                <span className={`grid size-7 shrink-0 place-items-center rounded-full ${task.completed ? "bg-mint/10 text-mint" : "bg-panel text-muted"}`}>{task.completed ? <Check size={15} /> : <span className="size-2 rounded-full bg-current" />}</span>
                <span className={`text-sm font-semibold ${task.completed ? "text-muted line-through" : "text-ink"}`}>{task.title}</span>
              </Link>
            )) : <p className="py-4 text-sm text-muted">No tienes tareas publicadas para hoy.</p>}
          </div>
        </section>

        {ownCorrections.length ? (
          <section className="mt-6"><h2 className="text-lg font-semibold tracking-tight text-ink">Mis correcciones</h2><div className="mt-2 divide-y divide-line">{ownCorrections.slice(0, 3).map((item) => <div key={item.id} className="flex min-h-14 items-center justify-between gap-3 py-2"><div><p className="text-sm font-semibold text-ink">{item.date}</p><p className="text-xs text-muted">{item.reason}</p></div><span className="shrink-0 rounded-full bg-panel px-2.5 py-1 text-xs font-semibold text-ink">{correctionStatusLabel(item.status)}</span></div>)}</div></section>
        ) : null}

        {reviewCorrections.length ? (
          <section id="mi-dia-correcciones" className="mt-6 scroll-mt-24">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Por revisar</h2>
            <p className="text-xs text-muted">Solicitudes de asistencia del equipo</p>
            <div className="mt-3 space-y-3">
              {reviewCorrections.map((item) => (
                <div key={item.id} className="rounded-2xl bg-card p-4 shadow-[0_8px_22px_rgb(20_21_26/0.07)]">
                  <div className="flex justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-ink">{item.userName}</p>
                      <p className="text-xs text-muted">{item.date} · {item.requestedArrivedAt || "sin entrada"}–{item.requestedLeftAt || "sin salida"}</p>
                    </div>
                    {item.evidenceUrl ? (
                      <a href={item.evidenceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-volt">
                        Ver evidencia <ExternalLink size={13} />
                      </a>
                    ) : null}
                  </div>
                  <p className="mt-3 text-sm leading-5 text-ink">{item.reason}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button variant="ghost" loading={reviewing === item.id} onClick={() => void reviewCorrection(item.id, "REJECT")}>No aprobar</Button>
                    <Button variant="success" loading={reviewing === item.id} onClick={() => void reviewCorrection(item.id, "APPROVE")}>Aprobar</Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/*
          ⚠️ Solo aparece cuando HAY reconocimiento. Una tarjeta vacía diciendo
          «0 este mes» todos los días es un recordatorio diario de que nadie te
          reconoció — lo contrario de para lo que existe esto.
        */}
        {data.kudos && data.kudos.recibidosMes > 0 ? (
          <Link href="/kudos" className="tappable mt-6 block">
            <Card className="flex items-start gap-3 p-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-volt/10 text-2xl" aria-hidden="true">
                {data.kudos.ultimo?.emoji ?? "\u2b50"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">
                  {data.kudos.recibidosMes === 1
                    ? "Te reconocieron este mes"
                    : `${data.kudos.recibidosMes} reconocimientos este mes`}
                </p>
                {data.kudos.ultimo ? (
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted">
                    {data.kudos.ultimo.message
                      ? `«${data.kudos.ultimo.message}» — ${data.kudos.ultimo.deQuien}`
                      : `De ${data.kudos.ultimo.deQuien}`}
                  </p>
                ) : null}
              </div>
              <ChevronRight size={18} className="mt-1 shrink-0 text-muted" />
            </Card>
          </Link>
        ) : null}

        {/*
          ⚠️ Sin esto, nueve pantallas del teléfono no tienen POR DÓNDE entrarse
          dentro de la APK: «Mi día» sustituyó a `/advisor` y `/manager`, y con
          ellas se fue `QuickActions`, que era su única puerta.
          Lo cubre `tests/accesos-telefono.test.ts`.
        */}
        {/*
          ⚠️ Aquí estaba «Todo lo demás», la rejilla de trece enlaces. Era la
          MISMA lista que la pestaña «Todo» de la barra inferior, y se llevaba
          media pantalla al final de la única que se abre a diario. Ver la
          cabecera de `Manana`.
        */}
        <CambiosHorario cambios={data.cambiosTurno} hoy={data.date} />
        <p className="mt-6 text-center text-[11px] text-muted">Clarvex {data.device.appVersion}</p>
      </AppFrame>
    </>
  );
}

function Quick({ href, icon, label, detail }: { href: string; icon: React.ReactNode; label: string; detail: string }) {
  return (
    <Link href={href} className="tappable flex min-h-[68px] items-center gap-3 rounded-2xl border border-line bg-card px-3.5 shadow-[0_3px_12px_rgb(24_20_40/0.04)]">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-volt/10 text-volt">{icon}</span>
      <span className="min-w-0"><span className="block text-sm font-semibold text-ink">{label}</span><span className="block truncate text-xs text-muted">{detail}</span></span>
    </Link>
  );
}
