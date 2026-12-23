"use client";

import { useSyncExternalStore } from "react";
import { cuentaAnioNuevo } from "@/lib/navidad";
import styles from "./NocheDeTienda.module.css";

function cadaSegundo(actualizar: () => void) {
  const id = window.setInterval(actualizar, 1000);
  return () => window.clearInterval(id);
}

const dos = (n: number) => String(n).padStart(2, "0");

/** Cronómetro para el 1 de enero. Sale del reloj, no resta: no se atrasa en reposo. */
export function CuentaAnioNuevo() {
  // El segundo es la instantánea: React solo repinta cuando de verdad cambia.
  const segundo = useSyncExternalStore(cadaSegundo, () => Math.floor(Date.now() / 1000), () => 0);
  if (!segundo) return null;
  const { anio, dias, horas, minutos, segundos } = cuentaAnioNuevo(segundo * 1000);
  const partes: [string, string][] = [
    [dos(horas), "h"],
    [dos(minutos), "min"],
    [dos(segundos), "s"]
  ];
  if (dias > 0) partes.unshift([String(dias), dias === 1 ? "día" : "días"]);

  return (
    <div className={styles.cuenta}>
      <span className={styles.para}>Para {anio}</span>
      {/* Sin anuncio: un lector de pantalla leería el cambio cada segundo. */}
      <span className={styles.reloj} role="timer" aria-live="off">
        {partes.map(([valor, unidad]) => (
          <span className={styles.parte} key={unidad}>
            <b>{valor}</b> <small>{unidad}</small>
          </span>
        ))}
      </span>
    </div>
  );
}
