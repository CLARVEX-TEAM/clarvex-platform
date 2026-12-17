"use client";

import { useSyncExternalStore } from "react";
import { temporada } from "@/lib/navidad";

function suscribir(actualizar: () => void) {
  // La pantalla puede quedar abierta al cambiar de día o volver del reposo.
  const id = window.setInterval(actualizar, 60_000);
  document.addEventListener("visibilitychange", actualizar);
  return () => {
    window.clearInterval(id);
    document.removeEventListener("visibilitychange", actualizar);
  };
}

export function useTemporada() {
  return useSyncExternalStore(suscribir, temporada, () => "" as const);
}
