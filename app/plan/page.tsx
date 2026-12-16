"use client";

import { useState } from "react";
import { dashboardDateKey } from "@/lib/dashboard-kpi";
import { motion } from "framer-motion";
import { ChevronRight, ClipboardList, Flame, Moon, Plus, Sparkles, SunMedium, X } from "lucide-react";
import { useOperationalData } from "@/lib/use-app-data";
import { writeAppData, type AppData } from "@/lib/app-data";
import { useSession } from "@/lib/use-session";
import { money } from "@/lib/format";
import type { Activity, User } from "@/lib/types";
import { CHORE_LABELS, ROTATING_ORDER } from "@/lib/chore-rules";
import { AppFrame, AppHeader, Badge, Card, EmptyState, ProfileAvatar, ProgressBar, ProgressRing, Skeleton } from "@/components/ui";
import { TaskList } from "@/components/TaskList";
import { DeleteButton, SaveButton } from "@/components/ActionButtons";
import { SendButton } from "@/components/SendButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";
import { AppButton, AppChipInput, AppDatePicker, AppInput, AppSelect, AppTextarea, type SelectOption } from "@/components/forms";
import { cn } from "@/lib/utils";

const days = ["Hoy", "Man", "Mie", "Jue", "Vie", "Sab", "Dom"];

function groupedActivities(activities: Activity[]) {
  return [
    { label: "Apertura", icon: SunMedium, items: activities.slice(0, 2) },
    { label: "Piso de venta", icon: Flame, items: activities.slice(2, Math.max(2, activities.length - 1)) },
    { label: "Cierre", icon: Moon, items: activities.slice(Math.max(2, activities.length - 1)) }
  ].filter((group) => group.items.length > 0);
}

export default function PlanPage() {
  const { session } = useSession();
  const { data, setData, loadError, load, staleLabel } = useOperationalData("plans");
  const [selectedDay, setSelectedDay] = useState("Hoy");
  const [userId, setUserId] = useState("");
  const [date, setDate] = useState(dashboardDateKey());
  const [dailyGoal, setDailyGoal] = useState("");
  const [focus, setFocus] = useState("");
  const [message, setMessage] = useState("");
  const [activityChips, setActivityChips] = useState<string[]>([]);
  const toast = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [genDate, setGenDate] = useState(dashboardDateKey());
  const [generating, setGenerating] = useState(false);
  const [genSaved, setGenSaved] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  // Crear plan nace cerrado: la pantalla se abre para VER el plan del dia,
  // y el formulario --fecha, meta, foco, mensaje y actividades-- ocupaba
  // mas de una pantalla por encima de el.
  const [creando, setCreando] = useState(false);

  async function suggestWithAI() {
    if (!userId) {
      toast("Por favor selecciona un asesor primero para generar su plan personalizado.", "error");
      return;
    }
    if (suggesting) return;
    setSuggesting(true);
    try {
      const res = await fetch("/api/ai/plan-manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, userId })
      });
      interface AIPlanPayload {
        focus?: string;
        message?: string;
        activities?: {
          comerciales?: string[];
          operativas?: string[];
          servicio?: string[];
          capacitacion?: string[];
        } | string[];
        error?: string;
      }
      const payload = await res.json() as AIPlanPayload;
      if (!res.ok) throw new Error(payload.error || "No se pudo obtener la sugerencia.");
      setFocus(payload.focus ?? "");
      setMessage(payload.message ?? "");
      
      let allActivities: string[] = [];
      if (payload.activities) {
        if (Array.isArray(payload.activities)) {
          allActivities = payload.activities;
        } else {
          allActivities = [
            ...(payload.activities.comerciales || []),
            ...(payload.activities.operativas || []),
            ...(payload.activities.servicio || []),
            ...(payload.activities.capacitacion || [])
          ];
        }
      }
      setActivityChips(allActivities);
      toast("Plan personalizado sugerido por la IA. ¡Revísalo antes de guardarlo!", "success");
    } catch (error: any) {
      toast(error.message || "Error al conectar con el Asistente IA.", "error");
    } finally {
      setSuggesting(false);
    }
  }



  if (!data) {
    return (
      <>
        <AppHeader title="Plan del dia" subtitle={loadError ? "No se pudo actualizar la información." : "Cargando…"} backHref="/manager" />
        <AppFrame>
          {loadError ? (
            <Card className="text-center">
              <p role="alert">Revisa tu conexión e inténtalo de nuevo.</p>
              <button type="button" className="mt-3 px-4 py-2 font-semibold text-volt" onClick={() => void load()}>Reintentar</button>
            </Card>
          ) : <div className="space-y-3">
            <Skeleton className="h-28 rounded-[28px]" />
            <Skeleton className="h-12 rounded-full" />
            <Skeleton className="h-44 rounded-[28px]" />
            <Skeleton className="h-44 rounded-[28px]" />
          </div>}
        </AppFrame>
      </>
    );
  }

  const advisors = data.users.filter((user) => user.role === "ASESOR");
  const advisorOptions: SelectOption[] = advisors.map((a) => ({
    value: a.id,
    label: a.name,
    description: "Asesor",
    photoUrl: a.photoUrl ?? null,
  }));
  const userName = (id: string) => data.users.find((user) => user.id === id)?.name ?? "Equipo";
  const planUser = (id: string) => data.users.find((user) => user.id === id);
  const isAdvisor = session?.role === "ASESOR";
  const visiblePlans = isAdvisor && session ? data.plans.filter((plan) => plan.userId === session.id) : data.plans;
  const totalActivities = visiblePlans.flatMap((plan) => plan.activities);
  const completed = totalActivities.filter((a) => a.completed).length;
  const dayProgress = totalActivities.length ? Math.round((completed / totalActivities.length) * 100) : 0;

  async function confirmDeletePlan() {
    const id = pendingDeleteId;
    if (!data || !id) return;
    setDeleting(true);
    const previous = data.plans;
    setData({ ...data, plans: data.plans.filter((plan) => plan.id !== id) });
    try {
      const response = await writeAppData("plans", `/api/plans/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("No se pudo eliminar.");
    } catch {
      setData({ ...data, plans: previous });
      toast("No se pudo eliminar el plan.", "error");
    } finally {
      setDeleting(false);
      setPendingDeleteId(null);
    }
  }

  async function createPlan(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || submitting) return;
    if (activityChips.length === 0) { toast("Agrega al menos una actividad.", "error"); return; }
    setSubmitting(true);
    try {
      const response = await writeAppData("plans", "/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, date, dailyGoal: Number(dailyGoal) || 0, focus, message, activities: activityChips })
      });
      const payload = await response.json() as { plan?: AppData["plans"][number]; error?: string };
      if (!response.ok || !payload.plan) { toast(payload.error ?? "No se pudo crear el plan.", "error"); return; }
      setData({ ...data, plans: [payload.plan, ...data.plans] });
      setDailyGoal(""); setFocus(""); setMessage(""); setActivityChips([]); setUserId("");
      toast("Plan creado.", "success");
      setSaved(true);
      setTimeout(() => setSaved(false), 1600);
    } catch {
      toast("No se pudo crear el plan.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function refreshPlans() {
    if (await load(true)) return true;
    toast("El cambio se guardó, pero no se pudo actualizar la lista.", "error");
    setData(null);
    return false;
  }

  async function generateDay() {
    if (!data || generating) return;
    setGenerating(true);
    try {
      const res = await writeAppData("plans", "/api/plans/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: genDate }) });
      const payload = await res.json() as { ok?: boolean; generated?: number; error?: string };
      if (!res.ok || !payload.ok) { toast(payload.error ?? "No se pudieron generar las actividades.", "error"); return; }
      if (!await refreshPlans()) return;
      toast(payload.generated ? `Actividades generadas para ${payload.generated} asesor(es).` : "No hay asesores trabajando ese día.", payload.generated ? "success" : "info");
      setGenSaved(true); setTimeout(() => setGenSaved(false), 1600);
    } catch {
      toast("No se pudieron generar las actividades.", "error");
    } finally {
      setGenerating(false);
    }
  }

  async function reassignChore(choreKey: string, toUserId: string) {
    if (!data || !toUserId) return;
    try {
      const res = await writeAppData("plans", "/api/plans/chores", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: genDate, choreKey, toUserId }) });
      const payload = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) { toast(payload.error ?? "No se pudo reasignar la tarea.", "error"); return; }
      if (!await refreshPlans()) return;
    } catch {
      toast("No se pudo reasignar la tarea.", "error");
    }
  }

  async function publishDay() {
    if (!data || publishing) return;
    setPublishing(true);
    try {
      const res = await writeAppData("plans", "/api/plans/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: genDate }) });
      const payload = await res.json() as { ok?: boolean; published?: number; error?: string };
      if (!res.ok || !payload.ok) { toast(payload.error ?? "No se pudo enviar el plan.", "error"); return; }
      if (!await refreshPlans()) return;
      toast(payload.published ? `Plan enviado a ${payload.published} asesor(es).` : "No había borradores por enviar.", payload.published ? "success" : "info");
      setPublished(true); setTimeout(() => setPublished(false), 1600);
    } catch {
      toast("No se pudo enviar el plan.", "error");
    } finally {
      setPublishing(false);
    }
  }

  // Tareas operativas rotativas ya generadas para el día seleccionado (autoKey → asesor asignado).
  const genPlans = data.plans.filter((plan) => plan.date === genDate);
  const choreAssignedTo: Record<string, string> = {};
  for (const plan of genPlans) {
    for (const activity of plan.activities) {
      if (activity.autoKey && activity.autoKey !== "VISUAL") choreAssignedTo[activity.autoKey] = plan.userId;
    }
  }
  const generatedChores = ROTATING_ORDER.filter((key) => choreAssignedTo[key]);
  const draftCount = genPlans.filter((plan) => plan.published === false).length;

  return (
    <>
      <AppHeader
        title="Plan del dia"
        subtitle={isAdvisor ? "Tu meta, enfoque y checklist." : "Metas, enfoque y checklist por asesor."}
        backHref={isAdvisor ? "/advisor" : "/manager"}
      />
      <AppFrame>
        {staleLabel && (
          <div role="status" className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-panel p-3 text-sm">
            <span>No se pudo actualizar. {staleLabel}</span>
            <button type="button" className="py-2 font-semibold text-volt" onClick={() => void load(true)}>Reintentar</button>
          </div>
        )}
        {/* ── Day tabs ── */}
        <div className="no-scrollbar tab-glass-shell -mx-1 mb-3 flex gap-1 overflow-x-auto overflow-y-hidden p-1 scroll-px-4">
          {days.map((day) => (
            <motion.button
              key={day}
              onClick={() => setSelectedDay(day)}
              whileTap={{ scale: 0.93 }}
              className="relative min-h-10 shrink-0 rounded-full px-3.5 text-[13px] font-semibold tracking-[-0.01em] transition"
            >
              {selectedDay === day ? (
                <motion.span
                  layoutId="plan-day-active"
                  className="absolute inset-0 rounded-full bg-volt shadow-[0_6px_16px_rgba(121,74,224,0.28)]"
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                />
              ) : null}
              <span className={cn("relative", selectedDay === day ? "text-white in-data-[surface=papel]:text-ink" : "text-muted hover:text-ink")}>
                {day}
              </span>
            </motion.button>
          ))}
        </div>

        {/* ── Progress card ── */}
        <div className="premium-hero mb-3 rounded-[28px] p-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-volt">Progreso del dia</p>
              <h2 className="mt-1 text-[2.4rem] font-semibold leading-none tracking-tighter text-ink">
                {dayProgress}%
              </h2>
              <p className="mt-1 text-xs font-semibold text-muted">
                {completed} de {totalActivities.length} actividades completadas
              </p>
            </div>
            <ProgressRing value={dayProgress} size={72} />
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-violet-100 dark:bg-[#3c3459] in-data-[surface=papel]:bg-volt/10 dark:in-data-[surface=papel]:bg-volt/10">
            <motion.div
              className="h-full rounded-full bg-linear-to-r from-violet-600 to-violet-400"
              initial={{ width: 0 }}
              animate={{ width: `${dayProgress}%` }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>

        {/* ── Actividades automáticas ── */}
        {!isAdvisor ? (
          <Card className="mb-3">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="text-volt" size={18} />
              <h2 className="text-lg font-semibold">Actividades automáticas</h2>
            </div>
            <p className="mb-3 text-sm text-muted">
              Asigna cíclico, limpieza y visual según las reglas de la tienda, rotando de forma justa entre los asesores que trabajan ese día.
            </p>
            <div className="grid gap-3">
              <AppDatePicker label="Día" value={genDate} onChange={setGenDate} />
              <AppButton type="button" variant="secondary" onClick={() => void generateDay()} loading={generating} success={genSaved} icon={<Sparkles size={17} />} className="w-full">
                Generar actividades del día
              </AppButton>
              {generatedChores.length > 0 ? (
                <div className="grid gap-2 border-t border-line pt-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-muted">Reasignar tareas operativas</p>
                  {generatedChores.map((key) => (
                    <AppSelect
                      key={key}
                      label={CHORE_LABELS[key]}
                      value={choreAssignedTo[key]}
                      onChange={(value) => void reassignChore(key, value)}
                      options={advisorOptions}
                      placeholder="Asignar a…"
                    />
                  ))}
                </div>
              ) : null}
              {draftCount > 0 ? (
                <SendButton type="button" onClick={() => void publishDay()} loading={publishing} success={published} sentLabel="¡Enviado!" className="w-full">
                  Enviar al equipo ({draftCount} {draftCount === 1 ? "borrador" : "borradores"})
                </SendButton>
              ) : null}
            </div>
          </Card>
        ) : null}

        {/* ── Crear plan ── */}
        {/*
          ⚠️ Plegar «Crear plan» es del rediseño de la APK. Fuera de ella
          --navegador, PWA, iPhone-- el formulario se queda abierto como antes:
          el botón y la X solo se pintan bajo `[data-surface="papel"]`.
        */}
        {!isAdvisor && !creando ? (
          <button
            type="button"
            onClick={() => setCreando(true)}
            className="solo-papel papel-elev tappable mb-3 flex min-h-14 w-full items-center gap-3 rounded-[18px] border border-line bg-card px-4 text-left transition active:scale-[0.99]"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-volt/10 text-volt">
              <Plus size={17} />
            </span>
            <span className="flex-1 text-[15px] font-semibold text-ink">Crear plan</span>
            <ChevronRight size={17} className="text-muted" />
          </button>
        ) : null}

        {!isAdvisor ? (
          <Card className={cn("mb-3", !creando && "fuera-de-papel")}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Crear plan</h2>
              <button
                type="button"
                onClick={() => void suggestWithAI()}
                disabled={suggesting}
                className="flex items-center gap-1.5 rounded-full bg-volt/15 px-3 py-1.5 text-xs font-semibold text-volt ring-1 ring-volt/40 transition active:scale-95 disabled:opacity-40"
              >
                <Sparkles size={13} className="text-volt animate-pulse" />
                {suggesting ? "Pensando..." : "Sugerir con IA"}
              </button>
              <button
                type="button"
                onClick={() => setCreando(false)}
                aria-label="Cerrar crear plan"
                className="solo-papel tappable grid size-10 shrink-0 place-items-center rounded-xl text-muted transition hover:text-ink"
              >
                <X size={18} />
              </button>
            </div>
            <form className="grid gap-3" onSubmit={createPlan}>
              <div className="grid grid-cols-2 gap-3">
                <AppDatePicker label="Fecha" value={date} onChange={setDate} required />
                <AppInput
                  label="Meta del dia"
                  type="number"
                  min="0"
                  value={dailyGoal}
                  onChange={(e) => setDailyGoal(e.target.value)}
                  required
                />
              </div>
              <AppSelect
                label="Asesor"
                value={userId}
                onChange={setUserId}
                options={advisorOptions}
                placeholder="Selecciona asesor"
              />
              <AppInput
                label="Enfoque del dia"
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                required
              />
              <AppTextarea
                label="Mensaje personalizado"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
              <AppChipInput
                label="Actividades"
                chips={activityChips}
                onChipsChange={setActivityChips}
              />
              <SaveButton type="submit" loading={submitting} success={saved} savedLabel="¡Creado!" className="w-full">
                Crear plan
              </SaveButton>
            </form>
          </Card>
        ) : null}

        {/* ── Plan cards ── */}
        <div className="space-y-2.5">
          {visiblePlans.map((plan) => {
            const planProgress = plan.activities.length
              ? Math.round((plan.activities.filter((a) => a.completed).length / plan.activities.length) * 100)
              : 0;
            return (
              <Card key={plan.id}>
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <ProfileAvatar name={userName(plan.userId)} photoUrl={planUser(plan.userId)?.photoUrl} size="sm" className="rounded-full shadow-none" />
                    {/* `min-w-0` tambien AQUI, no solo en el contenedor de
                        fuera: dentro de un flex un hijo tiene `min-width: auto`
                        y no se encoge por debajo de su contenido, asi que sin
                        esto el `truncate` del nombre no recorta nada y los
                        apellidos largos se metian debajo del importe. */}
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold">{userName(plan.userId)}</h2>
                      <p className="text-sm text-muted">{plan.date}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {!isAdvisor && plan.published === false ? <Badge tone="warn">Borrador</Badge> : null}
                    <Badge>{money(plan.dailyGoal)}</Badge>
                    {!isAdvisor ? (
                      <DeleteButton iconOnly onClick={() => setPendingDeleteId(plan.id)} className="size-9 border border-rose-200/60 bg-rose-50/60 dark:border-rose-500/30 dark:bg-rose-500/10 in-data-[surface=papel]:border-orchid/30 in-data-[surface=papel]:bg-orchid/10 dark:in-data-[surface=papel]:border-orchid/30 dark:in-data-[surface=papel]:bg-orchid/10" aria-label="Eliminar plan" />
                    ) : null}
                  </div>
                </div>
                <p className="font-semibold text-volt">{plan.focus}</p>
                <p className="mt-2 text-sm text-muted">{plan.message}</p>
                <ProgressBar value={planProgress} />
                <div className="mt-2.5 space-y-2.5">
                  {groupedActivities(plan.activities).map((group) => (
                    <section key={group.label}>
                      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
                        <group.icon className="text-volt" size={17} />
                        {group.label}
                      </div>
                      <TaskList
                        key={group.items.map((a) => a.id).join("-")}
                        activities={group.items}
                        canDelete={!isAdvisor}
                        onDeleted={(activityId) => setData((current) => current ? { ...current, plans: current.plans.map((p) => p.id === plan.id ? { ...p, activities: p.activities.filter((a) => a.id !== activityId) } : p) } : current)}
                      />
                    </section>
                  ))}
                  {!isAdvisor ? (
                    <AddActivity
                      planId={plan.id}
                      onAdded={(activity) => setData((current) => current ? { ...current, plans: current.plans.map((p) => p.id === plan.id ? { ...p, activities: [...p.activities, activity] } : p) } : current)}
                    />
                  ) : null}
                </div>
              </Card>
            );
          })}
          {visiblePlans.length === 0 ? (
            <Card>
              <EmptyState
                icon={ClipboardList}
                title="Sin plan asignado"
                description={isAdvisor ? "Cuando gerencia publique tu plan del día, aparecerá aquí con tu checklist y meta." : "Genera las actividades del día o crea un plan manual para empezar."}
              />
            </Card>
          ) : null}
        </div>
      </AppFrame>
      <ConfirmDialog
        open={pendingDeleteId !== null}
        title="¿Eliminar plan del día?"
        confirmLabel="Eliminar"
        loading={deleting}
        onConfirm={() => void confirmDeletePlan()}
        onCancel={() => setPendingDeleteId(null)}
      />
    </>
  );
}

function AddActivity({ planId, onAdded }: { planId: string; onAdded: (activity: Activity) => void }) {
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  async function add() {
    const value = title.trim();
    if (value.length < 3) { toast("La actividad debe tener al menos 3 caracteres.", "error"); return; }
    if (saving) return;
    setSaving(true);
    try {
      const res = await writeAppData("plans", `/api/plans/${planId}/activities`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: value }) });
      const payload = await res.json() as { activity?: Activity; error?: string };
      if (!res.ok || !payload.activity) { toast(payload.error ?? "No se pudo agregar la actividad.", "error"); return; }
      onAdded(payload.activity);
      setTitle("");
      toast("Actividad agregada.", "success");
    } catch {
      toast("No se pudo agregar la actividad.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex gap-2 border-t border-line pt-2.5">
      <input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void add(); } }}
        maxLength={300}
        placeholder="Agregar actividad…"
        className="min-h-10 min-w-0 flex-1 rounded-xl border border-line bg-panel px-3 text-sm font-semibold text-ink outline-hidden focus:border-volt"
      />
      <button
        type="button"
        onClick={() => void add()}
        disabled={saving || title.trim().length < 3}
        className="tappable grid size-10 shrink-0 place-items-center rounded-xl bg-volt text-white transition active:scale-95 disabled:opacity-40"
        aria-label="Agregar actividad"
      >
        <Plus size={18} />
      </button>
    </div>
  );
}

