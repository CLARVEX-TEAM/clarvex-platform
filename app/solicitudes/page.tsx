"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarOff, Check, Send, X } from "lucide-react";
import { enviarOGuardar, SE_ENVIA_SOLO } from "@/lib/enviar-o-guardar";
import { useSession } from "@/lib/use-session";
import { DAY_BALANCE_LABELS, SHIFT_TYPE_LABELS, dayBalanceField, formatRequestDate, isHourType } from "@/lib/shift-requests";
import type { User } from "@/lib/types";
import { AppFrame, AppHeader, Badge, Button, Card, EmptyState, ProfileAvatar, SinDatos, Skeleton } from "@/components/ui";
import { SelectorChips } from "@/components/ui/SelectorChips";
import { ShiftSwaps } from "@/components/ShiftSwaps";

type ShiftRequest = {
  id: string;
  date: string;
  type: string;
  hours: number | null;
  reason: string | null;
  status: "PENDIENTE" | "APROBADO" | "RECHAZADO";
  managerNote: string | null;
  createdAt: string;
  requester: { name: string; photoUrl?: string | null };
};

function typeLabel(request: { type: string; hours: number | null }) {
  const base = SHIFT_TYPE_LABELS[request.type] ?? request.type;
  return request.hours ? `${base} (${request.hours} h)` : base;
}

const statusTone: Record<string, "warn" | "success" | "danger"> = { PENDIENTE: "warn", APROBADO: "success", RECHAZADO: "danger" };
const statusLabel: Record<string, string> = { PENDIENTE: "Pendiente", APROBADO: "Aprobada", RECHAZADO: "Rechazada" };

export default function SolicitudesPage() {
  const { session } = useSession({ redirectOnMissing: true });
  const router = useRouter();
  const [requests, setRequests] = useState<ShiftRequest[]>([]);
  const [balance, setBalance] = useState(0);
  const [vacationDays, setVacationDays] = useState(0);
  const [paidDays, setPaidDays] = useState(0);
  const [loading, setLoading] = useState(true);
  const [date, setDate] = useState("");
  const [type, setType] = useState("VACACIONES");
  const [hours, setHours] = useState("");
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [fallo, setFallo] = useState(false);
  const isManager = Boolean(session && session.role !== "ASESOR");

  useEffect(() => {
    if (!session) return;
    void load();
  }, [session]);

  async function load() {
    try {
      const data = await fetch("/api/shift-requests", { cache: "no-store" }).then((response) => { if (!response.ok) throw new Error(); return response.json() as Promise<{ requests?: ShiftRequest[]; balance?: number; vacationDays?: number; paidDays?: number }>; });
      setFallo(false);
      setRequests(data.requests ?? []);
      setBalance(data.balance ?? 0);
      setVacationDays(data.vacationDays ?? 0);
      setPaidDays(data.paidDays ?? 0);
    } catch {
      setFallo(true);
    } finally {
      setLoading(false);
    }
  }

  async function submit() {
    if (!session) return;
    if (!date) { setStatus("Elige una fecha."); return; }
    const hoursValue = Number(hours);
    if (isHourType(type)) {
      if (!hoursValue || hoursValue <= 0) { setStatus("Indica cuántas horas."); return; }
      if (balance <= 0) { setStatus("No tienes saldo de horas disponible para solicitar."); return; }
      if (hoursValue > balance) { setStatus(`No puedes solicitar más horas de las disponibles (saldo: ${balance} h).`); return; }
    }
    const dayField = dayBalanceField(type);
    if (dayField) {
      const dayBalance = dayField === "vacationDays" ? vacationDays : paidDays;
      if (dayBalance < 1) { setStatus(`No tienes saldo de ${DAY_BALANCE_LABELS[dayField]} disponible.`); return; }
    }
    setSending(true);
    setStatus("");
    try {
      const envio = await enviarOGuardar({
        ruta: "/api/shift-requests", etiqueta: `Solicitud: ${SHIFT_TYPE_LABELS[type] ?? type}, ${date}`, userId: session.id,
        datos: { date, type, reason: reason.trim() || undefined, ...(isHourType(type) ? { hours: hoursValue } : {}) }
      });
      if (envio.estado === "rechazado") throw new Error(envio.error);
      setStatus(envio.estado === "guardado" ? SE_ENVIA_SOLO : "Solicitud enviada. ✅");
      setDate("");
      setReason("");
      setHours("");
      if (envio.estado === "enviado") await load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "No se pudo enviar la solicitud.");
    } finally {
      setSending(false);
    }
  }

  async function resolve(id: string, decision: "APROBADO" | "RECHAZADO") {
    setBusyId(id);
    try {
      const response = await fetch(`/api/shift-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: decision })
      });
      if (!response.ok) throw new Error();
      await load();
    } catch {
      setStatus("No se pudo actualizar la solicitud.");
    } finally {
      setBusyId(null);
    }
  }

  const pending = requests.filter((request) => request.status === "PENDIENTE");
  const history = requests.filter((request) => request.status !== "PENDIENTE");

  const dayField = dayBalanceField(type);
  const dayBalance = dayField === "vacationDays" ? vacationDays : dayField === "paidDays" ? paidDays : 0;
  const dayBlocked = dayField !== null && dayBalance < 1;
  const hourBlocked = isHourType(type) && (balance <= 0 || (Number(hours) || 0) > balance);

  return (
    <>
      <AppHeader title="Días y cambios" subtitle="Intercambia descansos con un compañero o pide días libres." backHref={isManager ? "/manager" : "/advisor"} />
      <AppFrame>
        {session ? <ShiftSwaps myId={session.id} /> : null}
        <Card className="mb-3 mt-3 p-3.5">
          <div className="mb-3 flex items-center gap-2">
            <CalendarOff className="text-volt" size={18} />
            <h2 className="text-lg font-semibold">Solicitar</h2>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Badge tone={balance > 0 ? "success" : "default"}>Horas: {balance} h</Badge>
            <Badge tone={vacationDays > 0 ? "success" : "default"}>Vacaciones: {vacationDays} d</Badge>
            <Badge tone={paidDays > 0 ? "success" : "default"}>Pago de día: {paidDays} d</Badge>
          </div>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="grid gap-1">
                <span className="text-xs font-bold text-muted">Fecha</span>
                <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="min-h-11 rounded-2xl border border-line bg-panel px-3 text-sm font-bold text-ink outline-hidden focus:border-volt" />
              </label>
              {/*
                ⚠️ Los dos `<optgroup>` NO eran decoracion: separan pedir un DIA
                de pedir HORAS de tu saldo, y de eso depende que el formulario
                pida horas mas abajo. Un solo grupo de chips perderia esa
                division, asi que van dos, cada uno con su titulo -- que ademas
                se lee sin abrir nada, al contrario que un optgroup.
              */}
              {/* Fuera de la APK, el <select> de antes del rediseño; dentro, las pastillas. `solo-papel` / `fuera-de-papel` en `app/papel.css`. */}
              <label className="fuera-de-papel grid gap-1">
                <span className="text-xs font-bold text-muted">Tipo</span>
                <select value={type} onChange={(event) => setType(event.target.value)} className="fuera-de-papel min-h-11 rounded-2xl border border-line bg-panel px-3 text-sm font-bold text-ink outline-hidden focus:border-volt">
                  <optgroup label="Día completo">
                    <option value="VACACIONES">Vacaciones</option>
                    <option value="DESCANSO">Descanso</option>
                    <option value="PAGO_DIA">Pago de día</option>
                  </optgroup>
                  <optgroup label="Permiso de horas">
                    <option value="SALIR_TEMPRANO">Salir temprano</option>
                    <option value="ENTRAR_TARDE">Entrar tarde</option>
                  </optgroup>
                </select>
              </label>
              <div className="solo-papel col-span-2 grid gap-3">
                <div>
                  <p className="mb-2 text-xs font-bold text-muted">Día completo</p>
                  <SelectorChips
                    ariaLabel="Solicitud de día completo"
                    value={type}
                    onChange={setType}
                    options={[
                      { value: "VACACIONES", label: "Vacaciones" },
                      { value: "DESCANSO", label: "Descanso" },
                      { value: "PAGO_DIA", label: "Pago de día" }
                    ]}
                  />
                </div>
                <div>
                  <p className="mb-2 text-xs font-bold text-muted">Permiso de horas</p>
                  <SelectorChips
                    ariaLabel="Permiso de horas"
                    value={type}
                    onChange={setType}
                    options={[
                      { value: "SALIR_TEMPRANO", label: "Salir temprano" },
                      { value: "ENTRAR_TARDE", label: "Entrar tarde" }
                    ]}
                  />
                </div>
              </div>
            </div>
            {isHourType(type) ? (
              <label className="grid gap-1">
                <span className="text-xs font-bold text-muted">Horas (de tu saldo de {balance} h)</span>
                <input type="number" step="0.5" min="0.5" inputMode="decimal" value={hours} onChange={(event) => setHours(event.target.value)} placeholder="Ej. 2" className="min-h-11 rounded-2xl border border-line bg-panel px-3 text-sm font-bold text-ink outline-hidden focus:border-volt" />
                {balance <= 0 ? (
                  <span className="text-xs font-semibold text-orchid">No tienes saldo de horas. No puedes solicitar horas.</span>
                ) : (Number(hours) || 0) > balance ? (
                  <span className="text-xs font-semibold text-orchid">Máximo {balance} h disponibles.</span>
                ) : null}
              </label>
            ) : null}
            {dayBlocked ? (
              <span className="text-xs font-semibold text-orchid">No tienes saldo de {DAY_BALANCE_LABELS[dayField!]} disponible. No puedes solicitar este tipo.</span>
            ) : null}
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={280} rows={2} placeholder="Motivo (opcional)…" className="rounded-2xl border border-line bg-panel px-3 py-2.5 text-sm font-semibold text-ink outline-hidden focus:border-volt" />
            <Button type="button" variant="primary" icon={<Send size={16} />} onClick={() => void submit()} disabled={sending || hourBlocked || dayBlocked} className="w-full">{sending ? "Enviando…" : "Enviar solicitud"}</Button>
            {status ? <p className="text-sm font-semibold text-muted">{status}</p> : null}
          </div>
        </Card>

        {isManager && pending.length > 0 ? (
          <Card className="mb-3 p-3.5">
            <h2 className="mb-2.5 text-lg font-semibold">Pendientes por aprobar</h2>
            <div className="space-y-2.5">
              {pending.map((request) => (
                <div key={request.id} className="rounded-2xl border border-line p-3">
                  <div className="flex items-center gap-2.5">
                    <ProfileAvatar name={request.requester.name} photoUrl={request.requester.photoUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{request.requester.name}</p>
                      <p className="text-xs text-muted">{typeLabel(request)} · {formatRequestDate(request.date)}</p>
                    </div>
                  </div>
                  {request.reason ? <p className="mt-2 text-sm text-muted">“{request.reason}”</p> : null}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button type="button" variant="primary" icon={<Check size={16} />} onClick={() => void resolve(request.id, "APROBADO")} disabled={busyId === request.id} className="min-h-10">Aprobar</Button>
                    <Button type="button" variant="ghost" icon={<X size={16} />} onClick={() => void resolve(request.id, "RECHAZADO")} disabled={busyId === request.id} className="min-h-10 text-orchid">Rechazar</Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ) : null}

        <Card className="p-3.5">
          <h2 className="mb-2.5 text-lg font-semibold">{isManager ? "Historial" : "Mis solicitudes"}</h2>
          {loading ? (
            <div className="space-y-2.5 py-2">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : requests.length === 0 && fallo ? (
            <SinDatos que="tus solicitudes y tus horas" onReintentar={() => void load()} />
          ) : (isManager ? history : requests).length === 0 ? (
            <EmptyState
              icon={CalendarOff}
              title="Sin solicitudes todavía"
              description={isManager ? "Cuando el equipo solicite días o permisos, aparecerán aquí." : "Usa el formulario de arriba para pedir vacaciones, descanso o permisos de horas."}
            />
          ) : (
            <div className="divide-y divide-white/[0.07]">
              {(isManager ? history : requests).map((request) => (
                <div key={request.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink">{isManager ? `${request.requester.name} · ` : ""}{typeLabel(request)}</p>
                    <p className="text-xs text-muted">{formatRequestDate(request.date)}</p>
                    {request.reason ? <p className="mt-0.5 text-xs text-muted">“{request.reason}”</p> : null}
                    {request.managerNote ? <p className="mt-0.5 text-xs text-muted">Nota: {request.managerNote}</p> : null}
                  </div>
                  <Badge tone={statusTone[request.status]}>{statusLabel[request.status]}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </AppFrame>
    </>
  );
}
