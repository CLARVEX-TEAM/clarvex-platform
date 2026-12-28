"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";


import { useRouter } from "next/navigation";
import { ClipboardCheck, Lock, Star } from "lucide-react";
import { enviarOGuardar, SE_ENVIA_SOLO, usePorEnviar } from "@/lib/enviar-o-guardar";
import { useSession } from "@/lib/use-session";
import type { User } from "@/lib/types";
import { AppFrame, AppHeader, Badge, Button, Card, EmptyState, SinDatos } from "@/components/ui";
import { useToast } from "@/components/Toast";

type Question = { id: string; text: string; type: "RATING" | "TEXT"; order: number };
type Survey = { id: string; title: string; description: string | null; anonymous: boolean; active: boolean; audience?: "ALL" | "ADVISORS"; targeted?: boolean; createdAt: string; questions: Question[]; responded: boolean; responseCount: number };

function EncuestasContent() {
  const { session } = useSession({ redirectOnMissing: true });
  const router = useRouter();
  const toast = useToast();
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Record<string, Record<string, { rating?: number; text?: string }>>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const porEnviar = usePorEnviar(/^\/api\/surveys\/[^/]+\/respond$/);
  // `?encuesta=<id>`: lo pone el aviso para llevar a ESA encuesta y no a la lista.
  const focusId = useSearchParams()!.get("encuesta");

  // Al llegar desde el aviso, traer la encuesta a la vista. Con varias en la
  // lista, aterrizar arriba del todo obliga a buscarla a mano.
  useEffect(() => {
    if (!focusId || loading) return;
    document.getElementById(`encuesta-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusId, loading]);

  useEffect(() => {
  }, [router]);

  useEffect(() => {
    if (!session) return;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const [fallo, setFallo] = useState(false);
  async function load() {
    try {
      const data = await fetch("/api/surveys", { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(); return r.json() as Promise<{ surveys?: Survey[] }>; });
      setSurveys(data.surveys ?? []);
      setFallo(false);
    } catch {
      setFallo(true);
      toast("No se pudieron cargar las encuestas.", "error");
    } finally {
      setLoading(false);
    }
  }

  function setRating(surveyId: string, questionId: string, rating: number) {
    setAnswers((prev) => ({ ...prev, [surveyId]: { ...prev[surveyId], [questionId]: { ...prev[surveyId]?.[questionId], rating } } }));
  }
  function setText(surveyId: string, questionId: string, text: string) {
    setAnswers((prev) => ({ ...prev, [surveyId]: { ...prev[surveyId], [questionId]: { ...prev[surveyId]?.[questionId], text } } }));
  }

  async function submit(survey: Survey) {
    if (!session) return;
    const surveyAnswers = answers[survey.id] ?? {};
    const missing = survey.questions.some((q) => {
      const a = surveyAnswers[q.id];
      return q.type === "RATING" ? !a?.rating : false; // texto es opcional
    });
    if (missing) { toast("Responde todas las calificaciones.", "error"); return; }
    setSendingId(survey.id);
    try {
      const payload = survey.questions.map((q) => ({ questionId: q.id, rating: surveyAnswers[q.id]?.rating, text: surveyAnswers[q.id]?.text }));
      const envio = await enviarOGuardar({
        ruta: `/api/surveys/${survey.id}/respond`, etiqueta: `Encuesta: ${survey.title}`, userId: session.id, datos: { answers: payload }
      });
      if (envio.estado === "rechazado") throw new Error(envio.error);
      toast(envio.estado === "guardado" ? SE_ENVIA_SOLO : "¡Gracias por tu respuesta! 🙌", "success");
      if (envio.estado === "enviado") await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "No se pudo enviar.", "error");
    } finally {
      setSendingId(null);
    }
  }

  const pending = surveys.filter((s) => s.active && s.targeted !== false && !s.responded && !porEnviar.includes(`/api/surveys/${s.id}/respond`));
  // Las que no son para esta persona se listan pero no se contestan: gerencia
  // necesita verlas para consultar resultados.
  const done = surveys.filter((s) => s.responded || !s.active || s.targeted === false);

  return (
    <>
      <AppHeader title="Encuestas" subtitle="Tu opinión cuenta" backHref={session?.role === "ASESOR" ? "/advisor" : "/manager"} />
      <AppFrame>
        {loading ? (
          <Card className="text-sm font-semibold text-muted">Cargando encuestas…</Card>
        ) : surveys.length === 0 && fallo ? (
          <Card><SinDatos que="las encuestas" onReintentar={() => void load()} /></Card>
        ) : surveys.length === 0 ? (
          <Card><EmptyState icon={ClipboardCheck} title="Sin encuestas" description="Cuando gerencia publique una encuesta, aparecerá aquí." /></Card>
        ) : (
          <div className="space-y-3">
            {pending.map((survey) => (
              <Card
                key={survey.id}
                id={`encuesta-${survey.id}`}
                className={cn("p-3.5", focusId === survey.id && "ring-2 ring-volt")}
              >
                <div className="mb-1 flex items-center gap-2">
                  <ClipboardCheck className="text-volt" size={18} />
                  <h2 className="text-lg font-semibold">{survey.title}</h2>
                </div>
                {survey.description ? <p className="mb-2 text-sm text-muted">{survey.description}</p> : null}
                {survey.anonymous ? <p className="mb-3 flex items-center gap-1 text-[11px] font-bold text-mint"><Lock size={12} /> Respuesta anónima</p> : null}
                <div className="space-y-4">
                  {survey.questions.map((q) => (
                    <div key={q.id}>
                      <p className="mb-2 text-sm font-bold text-ink">{q.text}</p>
                      {q.type === "RATING" ? (
                        <div className="flex gap-1.5">
                          {[1, 2, 3, 4, 5].map((star) => {
                            const active = (answers[survey.id]?.[q.id]?.rating ?? 0) >= star;
                            return (
                              <button key={star} type="button" onClick={() => setRating(survey.id, q.id, star)} aria-label={`${star} estrellas`} className="transition active:scale-90">
                                <Star size={30} className={active ? "fill-amber-400 text-ember" : "text-muted"} />
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <textarea value={answers[survey.id]?.[q.id]?.text ?? ""} onChange={(e) => setText(survey.id, q.id, e.target.value)} maxLength={500} rows={2} placeholder="Escribe tu respuesta (opcional)…" className="w-full rounded-2xl border border-line bg-panel px-3 py-2.5 text-sm font-semibold text-ink outline-hidden focus:border-volt" />
                      )}
                    </div>
                  ))}
                </div>
                <Button type="button" variant="primary" onClick={() => void submit(survey)} disabled={sendingId === survey.id} className="mt-4 w-full">
                  {sendingId === survey.id ? "Enviando…" : "Enviar respuesta"}
                </Button>
              </Card>
            ))}

            {done.length > 0 ? (
              <div className="pt-1">
                <p className="mb-2 px-1 text-xs font-bold uppercase tracking-widest text-muted">Anteriores</p>
                <div className="space-y-2.5">
                  {done.map((survey) => (
                    <Card key={survey.id} className="flex items-center justify-between gap-3 p-3.5">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{survey.title}</p>
                        <p className="text-xs text-muted">{survey.questions.length} pregunta{survey.questions.length === 1 ? "" : "s"}</p>
                      </div>
                      <Badge tone={survey.responded ? "success" : "default"}>{survey.responded ? "Respondida" : !survey.active ? "Borrador" : survey.targeted === false ? "Solo asesores" : "Cerrada"}</Badge>
                    </Card>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </AppFrame>
    </>
  );
}

/**
 * `useSearchParams()` obliga a un límite de Suspense: sin él, el build falla al
 * prerenderizar («Export encountered an error on /encuestas»). El `fallback` es
 * nulo porque el contenido ya trae su propio estado de carga.
 */
export default function EncuestasPage() {
  return (
    <Suspense fallback={null}>
      <EncuestasContent />
    </Suspense>
  );
}
