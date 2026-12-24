"use client";

import { useEffect, useRef, useState } from "react";
import { Capa } from "@/components/Capa";
import { volarSanta } from "@/lib/noche-de-santa";
import { todayInMonterrey } from "@/lib/mexico-timezone";
import styles from "./NocheDeSanta.module.css";

const DIBUJOS = {
  santa: "/branding/navidad/santa.svg",
  reno: "/branding/navidad/reno.svg",
  renoSalto: "/branding/navidad/reno-salto.svg"
};

const quieto = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Nada encima de la pantalla: ni la bienvenida, ni el candado, ni un aviso por aceptar. */
function pantallaLibre(banda: Element) {
  if (document.visibilityState !== "visible") return false;
  const { left, top, width, height } = banda.getBoundingClientRect();
  return banda.contains(document.elementFromPoint(left + width / 2, top + height / 2));
}

/**
 * La noche del 24 y el 25: Santa cruza la pantalla una vez al día y se quita con un
 * toque. Tocar la tienda de la banda lo vuelve a llamar.
 */
export function NocheDeSanta({ nombre }: { nombre?: string }) {
  const boton = useRef<HTMLButtonElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [volando, setVolando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const primero = nombre?.trim().split(/\s+/)[0] ?? "";

  useEffect(() => {
    const llave = "clarvex-santa-" + todayInMonterrey().toISOString().slice(0, 10);
    let visto = quieto();
    try { visto ||= localStorage.getItem(llave) === "1"; } catch { visto = true; }
    if (visto) return;
    // Si en medio minuto la pantalla no se despeja, se deja para otra visita.
    let intentos = 60;
    const id = window.setInterval(() => {
      const banda = boton.current?.closest("[data-temporada]");
      if (banda && pantallaLibre(banda)) {
        window.clearInterval(id);
        try { localStorage.setItem(llave, "1"); } catch { /* Sin almacenamiento solo se repite. */ }
        setVolando(true);
      } else if (--intentos <= 0) window.clearInterval(id);
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!volando) return;
    let parar = () => {};
    // `Capa` pinta un instante después: hasta entonces no hay lienzo que medir.
    const cuadro = requestAnimationFrame(() => {
      if (lienzo.current) parar = volarSanta(lienzo.current, {
        lineas: primero ? ["¡Feliz Navidad,", primero + "!"] : ["¡Feliz Navidad!"],
        dibujos: DIBUJOS,
        alTerminar: () => setSaliendo(true)
      });
    });
    const cerrar = () => setSaliendo(true);
    window.addEventListener("resize", cerrar);
    window.addEventListener("keydown", cerrar);
    document.addEventListener("visibilitychange", cerrar);
    return () => {
      cancelAnimationFrame(cuadro);
      parar();
      window.removeEventListener("resize", cerrar);
      window.removeEventListener("keydown", cerrar);
      document.removeEventListener("visibilitychange", cerrar);
    };
  }, [volando, primero]);

  useEffect(() => {
    if (!saliendo) return;
    const id = window.setTimeout(() => { setVolando(false); setSaliendo(false); }, 450);
    return () => window.clearTimeout(id);
  }, [saliendo]);

  return (
    <>
      <button ref={boton} type="button" className={styles.llamar} aria-label="Ver pasar a Santa" onClick={() => { if (!quieto()) setVolando(true); }} />
      {volando && (
        <Capa>
          <div className={styles.noche} data-saliendo={saliendo || undefined} data-noche-de-santa="" onClick={() => setSaliendo(true)}>
            <canvas ref={lienzo} aria-hidden="true" />
            <span className={styles.pista}>Toca para seguir</span>
          </div>
        </Capa>
      )}
    </>
  );
}
