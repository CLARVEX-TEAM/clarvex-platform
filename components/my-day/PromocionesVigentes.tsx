"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Megaphone } from "lucide-react";
import { ImagenAmpliable } from "@/components/VisorImagen";
import { invalidateAppData } from "@/lib/app-data";
import { haptic } from "@/lib/haptics";

export type PromocionVigente = { id: string; title: string; body: string; read: boolean; vence: string | null; imageUrl?: string | null };

const diaCorto = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", timeZone: "UTC" });

/**
 * Promociones y avisos que siguen vigentes, para leerlos y confirmarlos sin
 * salir de Mi día. Guarda la misma lectura que Comunicados.
 *
 * ⚠️ «Enterado» solo aparece con el texto ABIERTO: confirmar algo que no se ha
 * leído es justo lo que este botón viene a evitar.
 */
export function PromocionesVigentes({ avisos, onLeido }: { avisos?: PromocionVigente[]; onLeido: (id: string) => void }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  if (!avisos?.length) return null;

  async function confirmar(id: string) {
    setGuardando(id);
    setFallo(null);
    try {
      const respuesta = await fetch(`/api/announcements/${id}/read`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ read: true })
      });
      if (!respuesta.ok) throw new Error();
      haptic("success");
      invalidateAppData("announcements");
      window.dispatchEvent(new Event("notifications-updated"));
      onLeido(id);
      setAbierto(null);
    } catch {
      haptic("error");
      setFallo(id);
    } finally {
      setGuardando(null);
    }
  }

  return (
    <section className="mt-4 rounded-2xl border border-line bg-card px-5 pt-2 shadow-[0_3px_12px_rgb(24_20_40/0.04)]" aria-labelledby="mi-dia-promociones">
      <div className="flex items-center justify-between gap-3">
        <h2 id="mi-dia-promociones" className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Megaphone size={16} className="text-volt" aria-hidden /> Promociones y avisos
        </h2>
        <Link href="/comunicados" className="-mr-2 flex min-h-11 items-center px-2 text-xs font-semibold text-volt">Ver todos</Link>
      </div>
      <ul className="divide-y divide-line">
        {avisos.map((aviso) => {
          const esteAbierto = abierto === aviso.id;
          return (
            <li key={aviso.id}>
              <button
                type="button"
                aria-expanded={esteAbierto}
                onClick={() => setAbierto(esteAbierto ? null : aviso.id)}
                className="flex min-h-16 w-full items-center gap-3 py-3 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-semibold leading-snug text-ink">{aviso.title}</span>
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                    {aviso.read ? <><Check size={13} aria-hidden /> Enterado · </> : null}
                    {aviso.vence ? `Hasta el ${diaCorto.format(new Date(`${aviso.vence}T00:00:00Z`))}` : "Sin leer"}
                  </span>
                </span>
                <ChevronDown size={18} aria-hidden className={`shrink-0 text-muted transition-transform motion-reduce:transition-none ${esteAbierto ? "rotate-180" : ""}`} />
              </button>
              {esteAbierto ? (
                <div className="pb-4">
                  <p className="whitespace-pre-line break-words text-sm leading-relaxed text-ink">{aviso.body.trim()}</p>
                  {aviso.imageUrl ? (
                    <ImagenAmpliable src={aviso.imageUrl} alt={aviso.title} className="mt-3 block w-full overflow-hidden rounded-xl border border-line">
                      {/* Enlace firmado y temporal: el optimizador de Next no lo puede guardar. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={aviso.imageUrl} alt="" loading="lazy" className="max-h-64 w-full object-contain" />
                    </ImagenAmpliable>
                  ) : null}
                  {!aviso.read ? (
                    <button
                      type="button"
                      disabled={guardando === aviso.id}
                      onClick={() => void confirmar(aviso.id)}
                      className="tappable mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-card disabled:opacity-60"
                    >
                      <Check size={17} aria-hidden /> {guardando === aviso.id ? "Guardando…" : "Enterado"}
                    </button>
                  ) : null}
                  {fallo === aviso.id ? <p role="alert" className="mt-2 text-xs font-semibold text-orchid">No se guardó. Revisa tu conexión e inténtalo de nuevo.</p> : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
