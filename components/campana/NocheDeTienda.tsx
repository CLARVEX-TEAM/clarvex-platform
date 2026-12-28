"use client";

import type { ReactNode } from "react";
import { todayInMonterrey } from "@/lib/mexico-timezone";
import { esAnioNuevo, saludoDeTemporada } from "@/lib/navidad";
import { CuentaAnioNuevo } from "./CuentaAnioNuevo";
import { FuegosArtificiales } from "./FuegosArtificiales";
import { Inocentes } from "./Inocentes";
import { NocheDeSanta } from "./NocheDeSanta";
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
  const hoy = todayInMonterrey().toISOString().slice(0, 10);
  const logro = rendimiento && fechaVenta === hoy &&
    rendimiento.captured === true &&
    rendimiento.goal > 0 && rendimiento.sales >= rendimiento.goal;
  const nuevo = esAnioNuevo(fecha);
  const celebrar = logro || fecha === "enero";
  const nieva = fecha === "diciembre" || fecha === "navidad";

  return (
    <>
      <div className={styles.banda} data-temporada={fecha} data-nuevo={nuevo || undefined}>
        {nieva && <span aria-hidden="true" className={styles.nieve} />}
        {fecha === "enero" && <FuegosArtificiales duracion={hoy.endsWith("-01") ? 9000 : 3500} />}
        <Inocentes nombre={nombre} />
        <div className={styles.saludo}>
          <Titulo>{saludoDeTemporada(fecha, nombre)}</Titulo>
          {(fecha === "cuenta" || fecha === "fin") && <CuentaAnioNuevo />}
          {logro && <span className={styles.meta}>¡Cumpliste tu meta de hoy!</span>}
        </div>
        <div className={styles.tienda}>
          {celebrar && <span aria-hidden="true" className={styles.destellos} />}
          {fecha === "navidad" && <NocheDeSanta nombre={nombre} />}
        </div>
      </div>
      {clima}
    </>
  );
}
