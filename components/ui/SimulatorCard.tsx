"use client";

import { useId, useState } from "react";
import { accruedCommission, buildCommissionSimulation, commissionReference, commissionScenarios,
  computeNextBracketGap, findCommissionRule, formatCommissionLevel, type CommissionBasis } from "@/lib/commission";
import { money } from "@/lib/format";
import { formatWeeksElapsed, type MonthProjection } from "@/lib/kpi-view";
import type { CommissionRule, Role } from "@/lib/types";

type Props = {
  sales: number;
  goal: number;
  minimum?: number | null;
  rules: CommissionRule[];
  role: Role;
  basis?: CommissionBasis | null;
  periodLabel?: string;
  projection?: MonthProjection | null;
  onViewMonth?: () => void;
};

export function SimulatorCard({ periodLabel = "mensual", projection, onViewMonth, ...input }: Props) {
  const [draft, setDraft] = useState("");
  const id = useId();
  const reference = commissionReference(input);
  const base = input.basis === "META" ? "meta" : "mínimo";
  const scope = input.role === "ASESOR" ? "Tu venta personal" : "Venta de la tienda";
  const rules = input.rules.filter(rule => rule.active && rule.role === input.role);
  const real = accruedCommission(input);
  const realRule = findCommissionRule(rules, input.role, real.achievement);
  const customSales = draft === "" ? input.sales : Number(draft);
  const valid = Number.isFinite(customSales) && (draft === "" || customSales >= 0);
  const custom = valid ? accruedCommission({ ...input, sales: customSales }) : null;
  const customRule = custom && findCommissionRule(rules, input.role, custom.achievement);
  const gap = valid ? computeNextBracketGap({ sales: customSales, minimum: reference, rules, role: input.role }) : null;
  const { sliderMin, sliderMax } = buildCommissionSimulation(input);

  return <section aria-labelledby={id} className="space-y-4 rounded-2xl border border-line bg-card p-4 text-ink sm:p-5">
    <header>
      <h2 id={id} className="text-lg font-semibold">{onViewMonth ? "Simulación semanal" : "Tu comisión " + periodLabel}</h2>
      <p className="text-sm text-muted">{scope} · {input.role.toLowerCase()}</p>
      {onViewMonth && <div className="mt-2 text-sm text-muted">
        <p>{base === "mínimo" && (input.minimum ?? 0) > 0
          ? "Esta vista compara las ventas de la semana con el mínimo mensual registrado."
          : "Esta vista usa las ventas y la referencia de la semana."}</p>
        <button type="button" onClick={onViewMonth} className="mt-1 rounded py-2 font-semibold text-ink underline">Ver mi comisión del mes</button>
      </div>}
      {rules.some(rule => rule.payoutType === "FIXED" && rule.fixedAmountHigh != null && rule.fixedAmountHigh !== rule.fixedAmount) &&
        <p className="mt-1 text-xs text-muted">Los importes fijos se estiman con la tarifa regular.</p>}
    </header>
    {reference <= 0 || !rules.length ? <p className="text-sm text-muted">
      {reference <= 0 ? "Falta la referencia de ventas del periodo para estimar la comisión." : "Faltan las reglas de comisión de tu rol."}
    </p> : <>
      <div className="flex flex-wrap items-end justify-between gap-3 border-y border-line py-3">
        <div><p className="text-xs text-muted">Comisión estimada hasta ahora</p>
          <p className="text-2xl font-semibold tabular-nums">{realRule ? money(real.amount) : "Sin nivel aplicable"}</p></div>
        <p className="text-sm text-muted">Venta acumulada <strong className="text-ink">{money(input.sales)}</strong></p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {commissionScenarios(input).map(scenario => <div key={scenario.level} className="rounded-xl border border-line bg-panel p-3.5">
          <h3 className="text-sm font-semibold">{scenario.level === 100 ? (base === "meta" ? "Al llegar a la meta" : "Al llegar al mínimo") : "Al llegar al 115% " + (base === "meta" ? "de la meta" : "del mínimo")}</h3>
          <p className="mt-3 text-xs text-muted">Comisión total estimada</p>
          <p className="text-xl font-semibold tabular-nums">{scenario.amount === null ? "Sin nivel aplicable" : money(scenario.amount)}</p>
          <p className="mt-2 text-sm">Venta necesaria <strong>{money(scenario.sales)}</strong></p>
          <p className="text-sm text-muted">{scenario.remaining > 0 ? "Faltan " + money(scenario.remaining) + " en ventas" : "Ya alcanzaste esta venta"}</p>
          {scenario.rule && <p className="mt-2 text-xs text-muted">{scenario.rule.payoutType === "FIXED" ? "Importe fijo del nivel" : "Tasa sobre la venta: " + formatCommissionLevel(scenario.rule)}</p>}
        </div>)}
      </div>
      <details className="border-t border-line pt-2">
        <summary className="cursor-pointer py-2 text-sm font-semibold">Simular otra venta</summary>
        <label className="mt-2 block text-sm" htmlFor={id + "-venta"}>Venta total del periodo en pesos</label>
        <input id={id + "-venta"} type="number" inputMode="decimal" min="0" step="0.01" value={draft}
          placeholder={String(input.sales)} onChange={e => setDraft(e.target.value)}
          className="mt-1 w-full rounded-xl border border-line bg-panel px-3 py-2 tabular-nums" />
        <input type="range" aria-label="Ajustar venta simulada" min={sliderMin} max={sliderMax} step={500}
          value={Math.max(sliderMin, Math.min(sliderMax, valid ? customSales : sliderMin))}
          onChange={e => setDraft(e.target.value)} className="my-2 w-full" />
        <div aria-live="polite" className="text-sm">
          {valid && custom ? <>
            <p>Comisión a esa venta <strong>{customRule ? money(custom.amount) : "Sin nivel aplicable"}</strong></p>
            {customRule && realRule && draft !== "" && <p className="text-muted">Diferencia frente a hoy: {money(custom.amount - real.amount)}</p>}
            {gap && <p className="mt-1 text-muted">{gap.atTop ? "Nivel más alto alcanzado." :
              "Para el siguiente nivel (" + gap.targetAchievement + "%) faltan " + money(gap.salesNeeded) + " en ventas."}</p>}
          </> : <p>Escribe una venta de cero pesos o más.</p>}
        </div>
      </details>
      {projection && <div className="border-t border-line pt-3 text-sm">
        <h3 className="font-semibold">Proyección al cierre del mes</h3>
        <p>{money(projection.projectedCommission)} de comisión con {money(projection.projectedSales)} en ventas.</p>
        <p className="text-muted">Al ritmo de {formatWeeksElapsed(projection.weeksElapsed)} de {projection.totalWeeks} semanas · Nivel {projection.levelLabel}</p>
      </div>}
      <details className="border-t border-line pt-2">
        <summary className="cursor-pointer py-2 text-sm font-semibold">Ver niveles de comisión</summary>
        {rules.slice().sort((a,b) => a.minAchievement - b.minAchievement).map(rule => <div key={rule.id} className="flex justify-between gap-3 py-1 text-sm">
          <span>{rule.minAchievement}%{rule.maxAchievement == null ? " en adelante" : " a " + rule.maxAchievement + "%"}</span>
          <span>{formatCommissionLevel(rule)}{rule.payoutType === "FIXED" ? " fijos" : " de la venta"}</span>
        </div>)}
      </details>
    </>}
  </section>;
}
