"use client";

import { useSyncExternalStore } from "react";

function sinSuscripcion() {
  return () => {};
}

function esPwa() {
  return document.documentElement.dataset.surface !== "papel"
    && document.querySelector("[data-pwa-page]") !== null;
}

/** El servidor y la hidratación coinciden. El marcado de ruta define la superficie. */
export function useSuperficiePwa(): boolean {
  return useSyncExternalStore(sinSuscripcion, esPwa, () => false);
}

function esCompacta() {
  return document.documentElement.dataset.surface === "papel" || esPwa();
}

/** Formularios bajo demanda en las dos experiencias del teléfono. */
export function useInterfazCompacta(): boolean {
  return useSyncExternalStore(sinSuscripcion, esCompacta, () => false);
}
