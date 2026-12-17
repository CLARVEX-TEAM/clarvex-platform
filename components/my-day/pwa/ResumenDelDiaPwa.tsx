"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ShoppingBag, TicketCheck } from "lucide-react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { ShineBorder } from "@/components/externos/shine-border";
import { NocheDeTienda } from "@/components/campana/NocheDeTienda";
import { ClimaChip } from "@/components/my-day/ClimaIntro";
import type { Clima } from "@/lib/clima";
import { money } from "@/lib/format";
import {
  duracionCorta,
  faltanParaEntrar,
  momentoDelDia,
  mensajeSinTurno,
  type EntradaMomento
} from "@/lib/mi-dia-momento";

const ZONA_TIENDA = "America/Monterrey";

type Turno = { status?: string; start: string | null; end: string | null; summary: string } | null;
type Asistencia = { status: string; leftAt: string | null } | null;
type Rendimiento = { captured?: boolean; sales: number; goal: number; transactions: number; pieces: number };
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

function Kpi({ label, value, detail, icon }: { label: string; value: number; detail: string; icon: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4 shadow-[0_3px_12px_rgb(24_20_40/0.04)]">
      <div className="flex items-center gap-2">
        <span aria-hidden className="grid size-8 place-items-center rounded-xl bg-volt/10 text-volt">{icon}</span>
        <p className="text-xs font-medium text-muted">{label}</p>
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums tracking-[-0.03em] text-ink"><AnimatedNumber value={String(value)} duration={0.8} /></p>
      <p className="mt-1 text-xs text-muted">{detail}</p>
    </div>
  );
}

export function ResumenDelDia({
  nombre,
  fechaVenta,
  shift,
  attendance,
  performance,
  uniform: _uniform,
  clima,
  intro
}: {
  nombre: string;
  fechaVenta?: string;
  shift: Turno;
  attendance: Asistencia;
  performance: Rendimiento;
  uniform: Uniforme;
  clima?: Clima | null;
  intro?: ReactNode;
}) {
  const [ahora, setAhora] = useState<Date | null>(null);

  useEffect(() => {
    setAhora(new Date());
    const reloj = setInterval(() => setAhora(new Date()), 60_000);
    return () => clearInterval(reloj);
  }, []);

  const entrada: EntradaMomento = {
    minutosAhora: ahora ? minutosEnLaTienda(ahora) : null,
    estadoHorario: shift?.status,
    inicio: shift?.start ?? null,
    fin: shift?.end ?? null,
    estadoAsistencia: attendance?.status ?? null,
    salida: attendance?.leftAt ?? null
  };
  const momento = momentoDelDia(entrada);
  const aviso = mensajeSinTurno(entrada);
  const avance = performance.goal > 0 ? performance.sales / performance.goal : null;
  const saludo = momento === "cierre" ? "Cerraste" : momento === "antes" ? "Buen día" : "Hola";

  return (
    <header className="pt-1">
      <NocheDeTienda
        nombre={nombre}
        rendimiento={performance}
        fechaVenta={fechaVenta}
        clima={clima && <ClimaChip clima={clima} />}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-[-0.03em] text-ink">{saludo}, {nombre}</h1>
            <p className="mt-1 text-sm text-muted">{momento === "libre" ? "Tu día, sin prisa" : "Así va tu jornada"}</p>
          </div>
          {clima ? <div className="shrink-0"><ClimaChip clima={clima} /></div> : null}
        </div>
      </NocheDeTienda>

      <section className="paisaje-jornada relative mt-4 overflow-hidden rounded-2xl bg-[#6443b5] p-5 text-white shadow-[0_8px_24px_rgb(100_67_181/0.20)]" aria-label="Resumen de venta">
        <ShineBorder borderWidth={1} duration={16} shineColor={["#FFFFFF", "#B8A9F9", "#FFFFFF"]} />
        {intro}
        <div className="relative">
          {momento === null ? (
            <div aria-hidden className="h-[104px] animate-pulse rounded-xl bg-white/20" />
          ) : momento === "libre" || momento === "pendiente" ? (
            <div className="min-h-[104px]">
              <p className="text-sm font-medium text-white/80">Hoy</p>
              <p className="mt-2 text-3xl font-semibold tracking-[-0.035em]">{aviso.titulo}</p>
              <p className="mt-2 text-sm text-white/80">{aviso.detalle}</p>
            </div>
          ) : performance.captured === false && momento !== "antes" ? (
            <div className="min-h-[104px]">
              <p className="text-sm">Venta de hoy</p>
              <p className="mt-2 text-2xl font-semibold">Sin captura</p>
              {performance.goal > 0 ? <p className="mt-2 text-sm">Meta {money(performance.goal)}</p> : null}
            </div>
          ) : momento === "antes" ? (
            <div className="min-h-[104px]">
              <p className="text-sm font-medium text-white/80">Entras en</p>
              <p className="mt-1 text-4xl font-semibold leading-tight tabular-nums tracking-[-0.04em]">
                {duracionCorta(faltanParaEntrar(entrada) ?? 0)}
              </p>
              <p className="mt-2 text-sm text-white/80">Turno de {shift?.start} a {shift?.end}</p>
            </div>
          ) : (
            <div className="min-h-[104px]">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-white/80">Venta de hoy</p>
                {avance !== null ? (
                  <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold tabular-nums text-white">
                    {Math.round(avance * 100)}%
                  </span>
                ) : null}
              </div>
              <p className="mt-1.5 text-4xl font-semibold leading-tight tabular-nums tracking-[-0.04em]">
                <AnimatedNumber value={money(performance.sales)} />
              </p>
              <p className="mt-1.5 text-sm text-white/80">
                {avance !== null
                  ? performance.sales >= performance.goal
                    ? `Meta cumplida +${money(performance.sales - performance.goal)}`
                    : `Meta ${money(performance.goal)} · faltan ${money(performance.goal - performance.sales)}`
                  : "La meta de hoy todavía no está cargada"}
              </p>
              {avance !== null ? (
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/25" role="presentation">
                  <div
                    className="h-full rounded-full bg-white transition-[width] duration-500"
                    style={{ width: `${Math.min(100, Math.max(0, avance * 100))}%` }}
                  />
                </div>
              ) : null}
            </div>
          )}
        </div>
      </section>

      {performance.captured !== false && <div className="mt-3 grid grid-cols-2 gap-3">
        <Kpi label="Tickets" value={performance.transactions} detail={`${razon(performance.pieces, performance.transactions)} UPT`} icon={<TicketCheck size={17} strokeWidth={1.8} />} />
        <Kpi label="Prendas" value={performance.pieces} detail="Vendidas hoy" icon={<ShoppingBag size={17} strokeWidth={1.8} />} />
      </div>}

    </header>
  );
}
