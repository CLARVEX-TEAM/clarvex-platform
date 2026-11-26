"use client";

import { useEffect, useState } from "react";
import { ClimaChip } from "@/components/my-day/ClimaIntro";
import type { Clima } from "@/lib/clima";
import { money } from "@/lib/format";
import {
  duracionCorta,
  faltanParaEntrar,
  momentoDelDia,
  type EntradaMomento
} from "@/lib/mi-dia-momento";

const ZONA_TIENDA = "America/Monterrey";

type Turno = { start: string | null; end: string | null; summary: string } | null;
type Asistencia = { status: string; leftAt: string | null } | null;
type Rendimiento = { sales: number; goal: number; transactions: number; pieces: number };
type Uniforme = { top: string; bottom: string } | null;

function minutosEnLaTienda(fecha: Date): number {
  const partes = new Intl.DateTimeFormat("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: ZONA_TIENDA
  }).formatToParts(fecha);
  const hora = Number(partes.find((parte) => parte.type === "hour")?.value ?? 0);
  const minuto = Number(partes.find((parte) => parte.type === "minute")?.value ?? 0);
  return hora * 60 + minuto;
}

function razon(arriba: number, abajo: number): string {
  if (!abajo) return "—";
  return (arriba / abajo).toFixed(2);
}

function Kpi({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4 shadow-[0_3px_12px_rgb(15_23_42/0.04)]">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-[-0.03em] text-ink">{value}</p>
      <p className="mt-1 text-xs text-muted">{detail}</p>
    </div>
  );
}

export function ResumenDelDia({
  nombre,
  shift,
  attendance,
  performance,
  uniform: _uniform,
  clima
}: {
  nombre: string;
  shift: Turno;
  attendance: Asistencia;
  performance: Rendimiento;
  uniform: Uniforme;
  clima?: Clima | null;
}) {
  const [ahora, setAhora] = useState<Date | null>(null);

  useEffect(() => {
    setAhora(new Date());
    const reloj = setInterval(() => setAhora(new Date()), 60_000);
    return () => clearInterval(reloj);
  }, []);

  const entrada: EntradaMomento = {
    minutosAhora: ahora ? minutosEnLaTienda(ahora) : null,
    inicio: shift?.start ?? null,
    fin: shift?.end ?? null,
    estadoAsistencia: attendance?.status ?? null,
    salida: attendance?.leftAt ?? null
  };
  const momento = momentoDelDia(entrada);
  const avance = performance.goal > 0 ? performance.sales / performance.goal : null;
  const saludo = momento === "cierre" ? "Cerraste" : momento === "antes" ? "Buen día" : "Hola";

  return (
    <header className="pt-1">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-[-0.03em] text-ink">{saludo}, {nombre}</h1>
          <p className="mt-1 text-sm text-muted">{momento === "libre" ? "Tu día, sin prisa" : "Así va tu jornada"}</p>
        </div>
        {clima ? <div className="shrink-0"><ClimaChip clima={clima} /></div> : null}
      </div>

      <section className="relative mt-4 overflow-hidden rounded-2xl border border-line bg-card p-5 shadow-[0_4px_16px_rgb(15_23_42/0.05)]" aria-label="Resumen de venta">
        <div className="relative">
          {momento === null ? (
            <div aria-hidden className="h-[104px] animate-pulse rounded-xl bg-panel" />
          ) : momento === "libre" ? (
            <div className="min-h-[104px]">
              <p className="text-sm font-medium text-muted">Hoy</p>
              <p className="mt-2 text-3xl font-semibold tracking-[-0.035em] text-ink">Descansas</p>
              <p className="mt-2 text-sm text-muted">{shift?.summary ?? "No tienes turno cargado para hoy."}</p>
            </div>
          ) : momento === "antes" ? (
            <div className="min-h-[104px]">
              <p className="text-sm font-medium text-muted">Entras en</p>
              <p className="mt-1 text-4xl font-semibold leading-tight tabular-nums tracking-[-0.04em] text-ink">
                {duracionCorta(faltanParaEntrar(entrada) ?? 0)}
              </p>
              <p className="mt-2 text-sm text-muted">Turno de {shift?.start} a {shift?.end}</p>
            </div>
          ) : (
            <div className="min-h-[104px]">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-muted">Venta de hoy</p>
                {avance !== null ? (
                  <span className="rounded-full bg-volt/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-volt">
                    {Math.round(avance * 100)}%
                  </span>
                ) : null}
              </div>
              <p className="mt-1.5 text-4xl font-semibold leading-tight tabular-nums tracking-[-0.04em] text-ink">
                {money(performance.sales)}
              </p>
              <p className="mt-1.5 text-sm text-muted">
                {avance !== null
                  ? performance.sales >= performance.goal
                    ? `Meta cumplida +${money(performance.sales - performance.goal)}`
                    : `Meta ${money(performance.goal)} · faltan ${money(performance.goal - performance.sales)}`
                  : "La meta de hoy todavía no está cargada"}
              </p>
              {avance !== null ? (
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-line" role="presentation">
                  <div
                    className="h-full rounded-full bg-volt transition-[width] duration-500"
                    style={{ width: `${Math.min(100, Math.max(0, avance * 100))}%` }}
                  />
                </div>
              ) : null}
            </div>
          )}
        </div>
      </section>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Kpi label="Tickets" value={performance.transactions} detail={`${razon(performance.pieces, performance.transactions)} UPT`} />
        <Kpi label="Prendas" value={performance.pieces} detail="Vendidas hoy" />
      </div>

    </header>
  );
}
