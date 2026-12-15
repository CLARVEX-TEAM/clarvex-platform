"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CheckCircle2, MessageSquareText } from "lucide-react";
import { LARGO_OPINION } from "@/lib/feedback-equipo";

/**
 * La tarjeta de la portada que pide la opinión del equipo sobre la app.
 *
 * Se carga sola: fuera de fechas, en la demo o si ya opinó, no pinta nada. El
 * texto no se borra si el envío falla, y el reintento lleva la misma clave
 * mientras no cambie, para no guardar dos veces lo mismo.
 */
export function TuOpinion({ className = "mt-4" }: { className?: string }) {
  const titulo = useId();
  const ayuda = useId();
  const [visible, setVisible] = useState(false);
  const [abierta, setAbierta] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const [error, setError] = useState("");
  const envio = useRef<{ clave: string; texto: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch("/api/feedback", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { abierta: boolean; enviada?: boolean } | null) => {
        if (vivo) setVisible(Boolean(d?.abierta && !d.enviada));
      })
      .catch(() => undefined);
    return () => { vivo = false; };
  }, []);

  if (!visible) return null;

  async function enviar(event: React.FormEvent) {
    event.preventDefault();
    const limpio = texto.trim();
    if (enviando) return;
    if (limpio.length < 3) { setError("Escribe tu comentario antes de enviarlo."); return; }
    setEnviando(true);
    setError("");
    if (envio.current?.texto !== limpio) envio.current = { clave: crypto.randomUUID(), texto: limpio };
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": envio.current.clave },
        body: JSON.stringify({ texto: limpio })
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        setError(body?.error ?? "No se pudo enviar. Tu texto sigue aquí; inténtalo de nuevo.");
        return;
      }
      setEnviada(true);
    } catch {
      setError("No hay conexión. Tu texto sigue aquí; inténtalo de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section aria-labelledby={titulo} className={`rounded-2xl border border-line bg-card p-4 ${className}`}>
      {enviada ? (
        <div role="status" className="flex items-start gap-3">
          <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-mint" />
          <div>
            <h2 id={titulo} className="text-sm font-semibold text-ink">Gracias, ya lo recibimos</h2>
            <p className="mt-0.5 text-sm text-muted">Lo va a leer el equipo de Clarvex Technology.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-start gap-3">
            <MessageSquareText size={20} className="mt-0.5 shrink-0 text-volt" />
            <div className="min-w-0 flex-1">
              <h2 id={titulo} className="text-sm font-semibold text-ink">¿Qué piensas de Clarvex?</h2>
              <p id={ayuda} className="mt-0.5 text-sm leading-relaxed text-muted">
                Cuéntanos qué te sirve de la app y de los avisos, qué te sobra y qué cambiarías.
              </p>
            </div>
          </div>
          {abierta ? (
            <form onSubmit={enviar} className="mt-3">
              <textarea
                autoFocus
                value={texto}
                onChange={(event) => setTexto(event.target.value)}
                disabled={enviando}
                maxLength={LARGO_OPINION}
                rows={4}
                aria-labelledby={titulo}
                aria-describedby={ayuda}
                className="w-full rounded-xl border border-line bg-panel px-3 py-2.5 text-base text-ink outline-hidden focus:border-volt focus:ring-4 focus:ring-volt/15"
              />
              <p className="mt-1 text-xs text-muted">Lo recibe Clarvex Technology con tu nombre.</p>
              {error ? <p role="alert" className="mt-2 text-sm font-semibold text-orchid">{error}</p> : null}
              <div className="mt-3 flex gap-2">
                <button type="submit" disabled={enviando} className="min-h-11 flex-1 rounded-xl bg-ink px-4 text-sm font-semibold text-card disabled:opacity-60">
                  {enviando ? "Enviando…" : "Enviar opinión"}
                </button>
                <button type="button" disabled={enviando} onClick={() => setAbierta(false)} className="min-h-11 px-4 text-sm font-semibold text-muted">
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <button type="button" onClick={() => setAbierta(true)} className="mt-3 min-h-11 w-full rounded-xl bg-ink px-4 text-sm font-semibold text-card">
              Dar mi opinión
            </button>
          )}
        </>
      )}
    </section>
  );
}
