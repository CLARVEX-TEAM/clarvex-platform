"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, TrendingUp } from "lucide-react";
import type { MesEnCurso } from "@/lib/mes-en-curso";

const pesos = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const diaLargo = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/**
 * «¿Y cómo voy en el mes?», que fue lo que pidió el equipo en la encuesta de
 * diciembre. Las cifras son las de KPIs; ver `lib/mes-en-curso.ts`.
 */
export function TuMes({ sinConexion = false }: { sinConexion?: boolean }) {
  // `undefined` = todavía no contesta. Se reserva el hueco para que lo de abajo no salte.
  const [mes, setMes] = useState<MesEnCurso | null | undefined>(undefined);

  useEffect(() => {
    if (sinConexion) return;
    let vigente = true;
    fetch("/api/mi-dia/mes", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() as Promise<{ mes?: MesEnCurso | null }> : null))
      .then((payload) => { if (vigente) setMes(payload?.mes ?? null); })
      // Es una tarjeta de más: si falla, Mi día sigue entero sin ella.
      .catch(() => { if (vigente) setMes(null); });
    return () => { vigente = false; };
  }, [sinConexion]);

  if (sinConexion || mes === null) return null;
  if (mes === undefined) return <div aria-hidden className="mt-4 h-[212px] animate-pulse rounded-2xl border border-line bg-card motion-reduce:animate-none" />;
  return <TarjetaDelMes mes={mes} />;
}

export function TarjetaDelMes({ mes }: { mes: MesEnCurso }) {
  const avance = mes.meta > 0 ? mes.venta / mes.meta : null;
  const falta = mes.meta - mes.venta;
  const comision = mes.comision;

  return (
    <Link href="/kpis" aria-label="Ver mi mes completo en KPIs" className="tappable mt-4 block rounded-2xl border border-line bg-card px-5 py-5 shadow-[0_3px_12px_rgb(24_20_40/0.04)]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <TrendingUp size={16} className="text-volt" aria-hidden />
          {mes.alcance === "tienda" ? "El mes de la tienda" : "Tu mes"}
        </h2>
        <span className="flex items-center gap-1 text-xs font-semibold tabular-nums text-muted">
          {avance !== null ? `${Math.floor(avance * 100)} %` : null}
          <ChevronRight size={16} aria-hidden />
        </span>
      </div>

      <p className="mt-3 text-[30px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink">{pesos.format(mes.venta)}</p>
      <p className="mt-1.5 text-sm font-medium text-muted">
        {avance === null
          ? "La meta del mes todavía no está cargada."
          : falta > 0
            ? <>de {pesos.format(mes.meta)} · faltan <span className="text-ink">{pesos.format(falta)}</span></>
            : <>Meta de {pesos.format(mes.meta)} cumplida</>}
      </p>
      {avance !== null ? (
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-panel">
          <div className="h-2 rounded-full bg-volt" style={{ width: `${Math.max(0, Math.min(1, avance)) * 100}%` }} />
        </div>
      ) : null}

      {comision ? (
        <div className="mt-4 border-t border-line pt-4">
          <p className="flex items-baseline justify-between gap-3 text-sm text-muted">
            <span>Tu comisión va en</span>
            <span className="text-lg font-semibold tabular-nums text-ink">{pesos.format(comision.monto)}</span>
          </p>
          <p className="mt-1.5 text-sm leading-snug text-muted">
            {comision.siguiente
              ? <>Con {pesos.format(comision.siguiente.venta)} más de venta{mes.alcance === "tienda" ? " de tienda" : ""} sube a <span className="font-semibold text-ink">{pesos.format(comision.siguiente.monto)}</span>.</>
              : "Ya estás en el nivel más alto."}
          </p>
        </div>
      ) : null}
      <p className="mt-3 text-xs text-muted">
        {comision ? "Comisión estimada. " : ""}El mes cierra el {diaLargo.format(new Date(`${mes.cierra}T00:00:00Z`)).replace(",", "")}.
      </p>
    </Link>
  );
}
