"use client";

import { useSyncExternalStore } from "react";
import { hastaMedianoche, temporada } from "@/lib/navidad";

function suscribir(actualizar: () => void) {
  // La pantalla puede quedar abierta al cambiar de día o volver del reposo.
  const id = window.setInterval(actualizar, 60_000);
  // Y a las 12 en punto cambia sola: el contador llega a cero y sale el festejo.
  let medianoche: number;
  const programar = () => {
    medianoche = window.setTimeout(() => {
      actualizar();
      programar();
    }, hastaMedianoche() + 20);
  };
  programar();
  document.addEventListener("visibilitychange", actualizar);
  return () => {
    window.clearInterval(id);
    window.clearTimeout(medianoche);
    document.removeEventListener("visibilitychange", actualizar);
  };
}

export function useTemporada() {
  return useSyncExternalStore(suscribir, temporada, () => "" as const);
}
