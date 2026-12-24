"use client";

import { useEffect } from "react";
import { marcaDeTemporada } from "@/lib/navidad";
import { NieveEnLaBarra } from "@/components/campana/NieveEnLaBarra";
import { useTemporada } from "@/components/campana/useTemporada";
import { usePathname } from "next/navigation";
import { BottomNav } from "@/components/ui";
import { showsBottomNav } from "@/lib/rutas-telefono";

/**
 * Monta la barra inferior UNA vez para toda la app móvil.
 *
 * Antes la renderizaba cada página. Eso la destruía y la recreaba en cada
 * navegación, con dos consecuencias: la pastilla activa no podía animarse
 * —framer-motion no tiene entre qué interpolar si el componente muere— y se
 * pedía la sesión otra vez en cada cambio de pantalla.
 *
 * Va FUERA de `PageTransition` a propósito. Dentro quedaba envuelta por un
 * elemento animado, y cualquier `transform` en ese envoltorio crea un
 * *containing block* que rompe su `position: fixed`.
 */

/**
 * Rutas de la app móvil que llevan barra. Lista explícita, no un prefijo: hay
 * pares que se parecen y se comportan distinto.
 *
 * - `/chat` la lleva, pero `/chat/<id>` no: la conversación va a pantalla
 *   completa.
 * - `/conteos/marbetes` la lleva, pero `/conteos/marbetes/imprimir` no: es una
 *   vista para imprimir.
 *
 * Una página nueva NO la tendrá hasta añadirla aquí. Es el error menos malo:
 * una barra que falta se ve enseguida; una barra encima del login o tapando una
 * conversación es peor y más difícil de notar.
 */
export { ROUTES_WITH_NAV, showsBottomNav } from "@/lib/rutas-telefono";

export function AppChrome() {
  const pathname = usePathname() ?? "";
  const movil = showsBottomNav(pathname);
  const fecha = useTemporada();
  const decorar = Boolean(fecha) && (movil || pathname === "/escritorio" || pathname.startsWith("/escritorio/"));

  // Una sola marca para el contenido y la barra flotante, que viven en ramas distintas.
  useEffect(() => {
    if (!decorar) return;
    const raiz = document.documentElement;
    raiz.setAttribute("data-noche-tienda", marcaDeTemporada(fecha));
    return () => raiz.removeAttribute("data-noche-tienda");
  }, [decorar, fecha]);

  if (!movil) return null;
  return (
    <>
      <BottomNav />
      {(fecha === "diciembre" || fecha === "navidad") && <NieveEnLaBarra />}
    </>
  );
}
