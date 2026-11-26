"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import type { Accent } from "./shared";
import { accentText, accentBg } from "./shared";
import { GlassCard } from "./GlassCard";
import { StatusBadge } from "./StatusBadge";
import { ProgressBar } from "./ProgressBar";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { useSuperficiePwa } from "@/lib/superficie-pwa";

export function KPIStatCard({
  label,
  value,
  detail,
  tone = "volt",
  progress,
  delta,
  icon,
  compact = false,
  trend
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: Accent;
  progress?: number;
  delta?: string;
  icon?: React.ReactNode;
  compact?: boolean;
  /** Serie real (p. ej. últimos días). Sin ella, la tarjeta NO dibuja barras inventadas. */
  trend?: number[];
}) {
  // Normaliza la serie real a alturas 18–100%. Sin serie con al menos 2 puntos → sin
  // mini-gráfica: nunca fabricamos datos que parezcan una tendencia.
  const bars = (() => {
    if (!trend || trend.length < 2) return null;
    const max = Math.max(...trend);
    const min = Math.min(...trend);
    const span = max - min || 1;
    return trend.map((v) => 18 + ((v - min) / span) * 82);
  })();
  const pwa = useSuperficiePwa();
  return (
    <GlassCard className={cn(pwa
      ? compact ? "min-h-[100px] p-4" : "min-h-[140px] p-5"
      : compact ? "min-h-[98px] p-3" : "min-h-[142px] p-4")}>
      <div className="flex items-start justify-between gap-2">
        <p className={cn("text-[11px] uppercase text-muted", pwa ? "font-semibold tracking-[0.08em]" : "font-bold tracking-[0.12em]")}>{label}</p>
        {icon ? <span className={cn("grid place-items-center bg-volt/10", pwa ? compact ? "size-8 rounded-[12px]" : "size-10 rounded-[14px]" : compact ? "size-7 rounded-[14px]" : "size-9 rounded-[18px]", !pwa && "border border-line", accentText[tone])}>{icon}</span> : null}
        {!icon && delta ? <StatusBadge tone="success">{delta}</StatusBadge> : null}
      </div>
      <p className={cn("leading-none tracking-[-0.03em]", pwa ? "font-bold text-ink" : "font-semibold", pwa ? compact ? "mt-2 text-[1.5rem]" : "mt-3 text-[1.875rem]" : compact ? "mt-1.5 text-[1.4rem]" : "mt-3 text-[1.72rem]", !pwa && accentText[tone])}><AnimatedNumber value={value} /></p>
      {bars ? (
        <div className={cn("flex items-end", compact ? "mt-2 h-3 gap-1" : "mt-3 h-7 gap-1.5")}>
          {bars.map((height, index) => (
            <motion.span
              key={index}
              initial={{ height: 4, opacity: 0.35 }}
              animate={{ height: `${height}%`, opacity: 1 }}
              transition={{ delay: index * 0.035, duration: 0.28 }}
              className={cn("w-full rounded-full bg-line", index === bars.length - 1 && accentBg[tone])}
            />
          ))}
        </div>
      ) : null}
      {progress !== undefined && (!compact || !bars) ? <ProgressBar value={progress} tone={tone} /> : null}
      {detail ? <p className={cn("text-muted", compact ? "mt-1.5 text-[11px] leading-4" : "mt-2 text-[13px] leading-5")}>{detail}</p> : null}
    </GlassCard>
  );
}

export const StatCard = KPIStatCard;
