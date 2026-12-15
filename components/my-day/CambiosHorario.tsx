"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { CambioDelDia } from "@/lib/cambios-turno";

const VISIBLES = 3;
const DIA_MS = 86_400_000;
const enUtc = (opciones: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", ...opciones });
const diaSemana = enUtc({ weekday: "long" });
const diaMes = enUtc({ day: "numeric", month: "short" });

function nombreDelDia(dia: string, hoy: string): string {
  const diferencia = (Date.parse(dia) - Date.parse(hoy)) / DIA_MS;
  if (diferencia === 0) return "Hoy";
  if (diferencia === 1) return "Mañana";
  const nombre = diaSemana.format(new Date(dia));
  return nombre.charAt(0).toUpperCase() + nombre.slice(1);
}

/**
 * Los días cuyo horario cambió. Manda el horario que VALE; el anterior va en
 * chico, porque dos horarios con el mismo peso obligan a adivinar cuál es.
 */
export function CambiosHorario({ cambios, hoy }: { cambios?: CambioDelDia[]; hoy: string }) {
  const titulo = useId();
  const lista = useId();
  const [todos, setTodos] = useState(false);
  if (!cambios?.length) return null;
  const visibles = todos ? cambios : cambios.slice(0, VISIBLES);

  return (
    <section className="mt-4 rounded-2xl bg-card px-5 pb-2 pt-5" aria-labelledby={titulo}>
      <h2 id={titulo} className="font-semibold text-ink">Tu horario cambió</h2>
      <p className="mt-0.5 text-sm text-muted">Así quedaron tus próximos días.</p>
      <ul id={lista} className="mt-3 divide-y divide-line">
        {visibles.map((cambio) => (
          <li key={cambio.dia} className="flex items-start justify-between gap-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{nombreDelDia(cambio.dia, hoy)}</p>
              <p className="mt-0.5 text-xs text-muted">{diaMes.format(new Date(cambio.dia))}</p>
            </div>
            <div className="text-right">
              <p className="text-base font-semibold tabular-nums text-ink">{cambio.ahora}</p>
              <p className="mt-0.5 text-xs tabular-nums text-muted">{cambio.antes ? `Antes: ${cambio.antes}` : "Ya confirmado"}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t border-line">
        {cambios.length > VISIBLES ? (
          <button type="button" aria-expanded={todos} aria-controls={lista} onClick={() => setTodos(!todos)} className="min-h-11 text-volt">
            <span className="text-sm font-semibold">{todos ? "Ver menos" : `Ver los ${cambios.length} días`}</span>
          </button>
        ) : <span />}
        <Link href="/horarios" className="flex min-h-11 items-center gap-1 text-sm font-semibold text-volt">
          Horario completo <ChevronRight size={16} aria-hidden />
        </Link>
      </div>
    </section>
  );
}
