"use client";

import type { ReactNode } from "react";
import { todayInMonterrey } from "@/lib/mexico-timezone";
import { saludoDeTemporada } from "@/lib/navidad";
import { useTemporada } from "./useTemporada";
import styles from "./NocheDeTienda.module.css";

type Props = {
  nombre?: string;
  fechaVenta?: string;
  children?: ReactNode;
  clima?: ReactNode;
  rendimiento?: { captured?: boolean; goal: number; sales: number };
};

export function NocheDeTienda({ nombre, rendimiento, fechaVenta, children, clima }: Props) {
  const fecha = useTemporada();
  if (!fecha) return children ?? null;
  const Titulo = children ? "h1" : "div";
  const logro = rendimiento && fechaVenta === todayInMonterrey().toISOString().slice(0, 10) &&
    rendimiento.captured === true &&
    rendimiento.goal > 0 && rendimiento.sales >= rendimiento.goal;
  const celebrar = logro || fecha === "fin" || fecha === "enero";

  return (
    <>
      <div className={styles.banda} data-temporada={fecha}>
        <div className={styles.saludo}>
          <Titulo>{saludoDeTemporada(fecha, nombre)}</Titulo>
          {logro && <span className={styles.meta}>¡Cumpliste tu meta de hoy!</span>}
        </div>
        <div aria-hidden="true" className={styles.tienda}>
          {celebrar && <span className={styles.destellos} />}
        </div>
      </div>
      {clima}
    </>
  );
}
