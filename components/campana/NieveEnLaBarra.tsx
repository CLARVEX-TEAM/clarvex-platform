"use client";

import { useEffect, useRef } from "react";
import { nevar } from "@/lib/nevada";

/**
 * La nieve de diciembre: cae sobre la pantalla y se junta encima de la barra de abajo.
 * Vive en `AppChrome`, así que no se pierde lo acumulado al cambiar de pantalla.
 */
export function NieveEnLaBarra() {
  const lienzo = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let parar = () => {};
    // La barra espera a la sesión, y en el celular de la tienda no aparece nunca.
    let intentos = 60;
    const id = window.setInterval(() => {
      const barra = document.querySelector<HTMLElement>("[data-barra-abajo]");
      if (barra && lienzo.current) {
        window.clearInterval(id);
        parar = nevar(lienzo.current, barra);
      } else if (--intentos <= 0) window.clearInterval(id);
    }, 300);
    return () => {
      window.clearInterval(id);
      parar();
    };
  }, []);

  return <canvas ref={lienzo} aria-hidden="true" data-nevada="" className="pointer-events-none fixed inset-0 z-[41] h-dvh w-screen print:hidden" />;
}
