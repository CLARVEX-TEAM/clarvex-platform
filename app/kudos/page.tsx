"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { HeartHandshake, Send, Trophy } from "lucide-react";
import { enviarOGuardar, SE_ENVIA_SOLO } from "@/lib/enviar-o-guardar";
import { useSession } from "@/lib/use-session";
import { fetchAppData } from "@/lib/app-data";
import { KUDO_OPTIONS } from "@/lib/kudos";
import type { User } from "@/lib/types";
import { AppFrame, AppHeader, Badge, Button, Card, ProfileAvatar, SinDatos } from "@/components/ui";
import { AppSelect } from "@/components/forms";
import { Confetti } from "@/components/Confetti";

type KudoItem = { id: string; emoji: string; message: string | null; from: { name: string; photoUrl?: string | null }; to: { name: string; photoUrl?: string | null }; createdAt: string };
type TopWeek = { name: string; photoUrl: string | null; count: number } | null;
type Teammate = { id: string; name: string; photoUrl?: string | null };

export default function KudosPage() {
  const { session } = useSession({ redirectOnMissing: true });
  const router = useRouter();
  const [team, setTeam] = useState<Teammate[]>([]);
  const [kudos, setKudos] = useState<KudoItem[]>([]);
  const [topWeek, setTopWeek] = useState<TopWeek>(null);
  const [toUserId, setToUserId] = useState("");
  const [emoji, setEmoji] = useState(KUDO_OPTIONS[0].emoji);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [fallo, setFallo] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);

  useEffect(() => {
    if (!session) return;
    void loadAll(session.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  async function refreshFeed() {
    const payload = await fetch("/api/kudos", { cache: "no-store" }).then((response) => { if (!response.ok) throw new Error(); return response.json() as Promise<{ kudos?: KudoItem[]; topWeek?: TopWeek }>; });
    setFallo(false);
    setKudos(payload.kudos ?? []);
    setTopWeek(payload.topWeek ?? null);
  }

  async function loadAll(currentUserId: string) {
    // Por separado: que falte la lista de compañeros no esconde los reconocimientos.
    const [equipo, recientes] = await Promise.allSettled([fetchAppData({ scope: "users" }), refreshFeed()]);
    if (equipo.status === "fulfilled") {
      setTeam(equipo.value.users.filter((u) => u.id !== currentUserId).map((u) => ({ id: u.id, name: u.name, photoUrl: u.photoUrl })));
    } else setStatus("No se pudo cargar la lista de compañeros.");
    setFallo(recientes.status === "rejected");
    setLoading(false);
  }

  async function send() {
    if (!session) return;
    if (!toUserId) { setStatus("Elige a quién reconocer."); return; }
    setSending(true);
    setStatus("");
    try {
      const nombre = team.find((companero) => companero.id === toUserId)?.name ?? "tu equipo";
      const envio = await enviarOGuardar({
        ruta: "/api/kudos", etiqueta: `Reconocimiento a ${nombre}`, userId: session.id,
        datos: { toUserId, emoji, message: message.trim() || undefined }
      });
      if (envio.estado === "rechazado") throw new Error(envio.error);
      const guardado = envio.estado === "guardado";
      setStatus(guardado ? SE_ENVIA_SOLO : "¡Reconocimiento enviado! 🎉");
      setShowConfetti(true);
      setTimeout(() => setShowConfetti(false), 2600);
      setMessage("");
      setToUserId("");
      if (!guardado) await refreshFeed();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "No se pudo enviar.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <AppHeader title="Reconocimiento" subtitle="Reconoce el buen trabajo de tu equipo" backHref={session?.role === "ASESOR" ? "/advisor" : "/manager"} />
      <Confetti show={showConfetti} />
      <AppFrame>
        {topWeek ? (
          <Card className="mb-3 border border-ember/30 bg-ember/8 p-3.5 ">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-volt/10 text-ember"><Trophy size={22} /></span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-muted">Reconocido de la semana</p>
                <div className="mt-0.5 flex items-center gap-2">
                  <ProfileAvatar name={topWeek.name} photoUrl={topWeek.photoUrl} size="sm" />
                  <p className="truncate font-semibold text-ink">{topWeek.name}</p>
                </div>
                <p className="mt-0.5 text-xs text-muted">{topWeek.count} {topWeek.count === 1 ? "reconocimiento" : "reconocimientos"} esta semana 🎉</p>
              </div>
            </div>
          </Card>
        ) : null}

        <Card className="mb-3 p-3.5">
          <div className="mb-3 flex items-center gap-2">
            <HeartHandshake className="text-volt" size={18} />
            <h2 className="text-lg font-semibold">Reconocer a alguien</h2>
          </div>
          <div className="grid gap-3">
            {/*
              ⚠️ Aqui NO van chips: el equipo puede ser de doce personas y doce
              pastillas con nombres llenan la pantalla antes del mensaje. Va la
              hoja inferior de `AppSelect`, que ademas enseña la FOTO de cada
              quien --se esta eligiendo a una persona, y una cara se reconoce
              mas rapido que un nombre en una lista.
            */}
            <AppSelect
              label="¿A quién?"
              placeholder="Elige un integrante…"
              value={toUserId}
              onChange={setToUserId}
              options={team.map((member) => ({ value: member.id, label: member.name, photoUrl: member.photoUrl ?? null }))}
            />
            <div className="flex flex-wrap gap-1.5">
              {KUDO_OPTIONS.map((option) => (
                <button
                  key={option.emoji}
                  type="button"
                  onClick={() => setEmoji(option.emoji)}
                  aria-pressed={emoji === option.emoji}
                  className={`flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-bold transition active:scale-95 ${emoji === option.emoji ? "bg-volt/15 text-ink ring-1 ring-volt/40" : "bg-panel text-muted ring-1 ring-line"}`}
                >
                  <span>{option.emoji}</span><span className="text-xs">{option.label}</span>
                </button>
              ))}
            </div>
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              maxLength={280}
              rows={2}
              placeholder="Mensaje (opcional)…"
              className="rounded-2xl border border-line bg-panel px-3 py-2.5 text-sm font-semibold text-ink outline-hidden focus:border-volt"
            />
            <Button type="button" variant="primary" icon={<Send size={16} />} onClick={() => void send()} disabled={sending} className="w-full">
              {sending ? "Enviando…" : "Enviar reconocimiento"}
            </Button>
            {status ? <p className="text-sm font-semibold text-muted">{status}</p> : null}
          </div>
        </Card>

        <Card className="p-3.5">
          <h2 className="mb-2.5 text-lg font-semibold">Reconocimientos recientes</h2>
          {loading ? (
            <p className="py-4 text-sm font-semibold text-muted">Cargando…</p>
          ) : kudos.length === 0 && fallo ? (
            <SinDatos que="los reconocimientos" onReintentar={() => session && void loadAll(session.id)} />
          ) : kudos.length === 0 ? (
            <p className="py-4 text-sm text-muted">Aún no hay reconocimientos. ¡Sé el primero! 👏</p>
          ) : (
            <div className="divide-y divide-white/[0.07]">
              {kudos.map((kudo, index) => (
                <motion.div
                  key={kudo.id}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: Math.min(index * 0.05, 0.4) }}
                  className="flex items-start gap-3 py-2.5"
                >
                  <span className="mt-0.5 text-xl">{kudo.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink"><span className="text-volt">{kudo.from.name}</span> → {kudo.to.name}</p>
                    {kudo.message ? <p className="mt-0.5 text-sm text-muted">{kudo.message}</p> : null}
                    <p className="mt-0.5 text-[11px] text-muted">{new Date(kudo.createdAt).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </Card>
      </AppFrame>
    </>
  );
}
