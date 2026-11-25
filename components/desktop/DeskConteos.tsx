"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarCheck, ClipboardList, Settings2 } from "lucide-react";
import type { DeskConteosProps } from "@/components/conteos/ConteosList";
import { Badge, ProgressBar } from "@/components/ui";
import { DeskButton, DeskEmpty, DeskSkeleton, deskTd, deskTh, deskThead, deskTr } from "./DeskUI";
import ui from "@/app/escritorio/operacion.module.css";

const base = "/escritorio/conteos";
const day = new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: "UTC" });
const filters = ["Todos", "En curso", "Cerrados"] as const;

export function DeskConteos({ counts, manager, totalTags, creating, createCount, error }: DeskConteosProps) {
  const [filter, setFilter] = useState<(typeof filters)[number]>("Todos");
  const active = counts?.find(count => count.status === "OPEN");
  const rows = counts?.filter(count => filter === "Todos" || (count.status === "OPEN") === (filter === "En curso"));

  return (
    <div className={ui.sections}>
      <div className={ui.toolbar}>
        <div className={ui.shortcuts}>
          <Link href={base + "/dama"}><CalendarCheck size={17} aria-hidden /> Conteo diario · Dama</Link>
          {manager && <Link href={base + "/marbetes"}><Settings2 size={17} aria-hidden /> Marbetes</Link>}
        </div>
        {active ? <Link className={ui.primary} href={base + "/" + active.id}>Seguir contando <ArrowRight size={16} aria-hidden /></Link>
          : manager && <DeskButton disabled={creating || counts === null} onClick={createCount}>{creating ? "Abriendo…" : "Abrir conteo de hoy"}</DeskButton>}
      </div>
      {error && <p role="alert" className="text-ui text-danger">{error}</p>}
      {manager && counts !== null && totalTags === 0 && <p className="text-ui text-muted">Para comenzar, registra los rangos de tienda y bodega en <Link className="text-accent underline" href={base + "/marbetes"}>Marbetes</Link>.</p>}
      <section className={ui.sheet} aria-labelledby="count-history">
        <div className={ui.heading}>
          <h2 id="count-history">Registro de conteos</h2>
          <div role="group" aria-label="Filtrar conteos" className={ui.nav}>
            {filters.map(item => <button type="button" key={item} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}
          </div>
        </div>
        {counts === null ? <DeskSkeleton className="mt-4 h-36" /> : rows?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Conteos por fecha, estado y avance</caption>
              <thead className={deskThead}>
                <tr>{["Fecha del conteo", "Estado", "Marbetes contados", "Piezas"].map(label => <th key={label} scope="col" className={deskTh}>{label}</th>)}</tr>
              </thead>
              <tbody>{rows.map(row => (
                <tr key={row.id} className={deskTr}>
                  <th scope="row" className={deskTd}><Link className={ui.rowLink} href={base + "/" + row.id}>{day.format(new Date(row.date + "T12:00:00Z"))}<ArrowRight size={14} aria-hidden /></Link></th>
                  <td className={deskTd}><Badge tone={row.status === "OPEN" ? "success" : "default"}>{row.status === "OPEN" ? "En curso" : "Cerrado"}</Badge></td>
                  <td className={deskTd}><div className={ui.tagProgress}><span>{row.counted} / {row.totalTags}</span>{row.totalTags > 0 && <ProgressBar value={row.counted / row.totalTags * 100} />}</div></td>
                  <td className={deskTd}>{row.pieces.toLocaleString("es-MX")}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <DeskEmpty icon={ClipboardList} title={counts.length ? "Sin conteos en esta vista" : "Aún no hay conteos"} hint={counts.length ? "Selecciona otro estado." : manager ? "Abre el primero desde esta pantalla." : "Gerencia abrirá el próximo conteo."} />}
      </section>
    </div>
  );
}
