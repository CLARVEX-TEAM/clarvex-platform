"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Capa } from "@/components/Capa";
import { Confetti } from "@/components/Confetti";
import { hayPistaDeDemo } from "@/lib/demo";
import { todayInMonterrey } from "@/lib/mexico-timezone";
import { pantallaLibre } from "./pantalla-libre";
import styles from "./Inocentes.module.css";

/** Solo este día. Para repetirla otro año se cambia la fecha. */
const DIA = "2026-12-28";
const LLAVE = "clarvex-inocentes-" + DIA;
const GIRO = 700;
const DE_CABEZA = 3000;

const quieto = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Pone la pantalla de cabeza tres segundos y la endereza; un toque la endereza antes.
 *
 * Gira la «foto viva» que hace el navegador en una transición de vista. Girar el `body`
 * convertiría cada `position: fixed` en relativo a él y movería la barra y el scroll.
 */
async function ponerDeCabeza() {
  const html = document.documentElement;
  const giro = document.startViewTransition(() => {});
  const enderezar = () => giro.skipTransition();
  window.addEventListener("pointerdown", enderezar);
  window.addEventListener("keydown", enderezar);
  try {
    await giro.ready;
    // De lado, una pantalla alta no cabe: se encoge lo justo mientras pasa.
    const cabe = Math.min(innerWidth, innerHeight) / Math.max(innerWidth, innerHeight);
    const total = GIRO * 2 + DE_CABEZA;
    const lado = GIRO / 2 / total;
    const vuelta = GIRO / total;
    html.animate([
      { offset: 0, transform: "rotate(0deg) scale(1)", easing: "ease-in" },
      { offset: lado, transform: `rotate(90deg) scale(${cabe})`, easing: "ease-out" },
      { offset: vuelta, transform: "rotate(180deg) scale(1)" },
      { offset: 1 - vuelta, transform: "rotate(180deg) scale(1)", easing: "ease-in" },
      { offset: 1 - lado, transform: `rotate(270deg) scale(${cabe})`, easing: "ease-out" },
      { offset: 1, transform: "rotate(360deg) scale(1)" }
    ], { duration: total, pseudoElement: "::view-transition-group(root)" });
    html.animate({ backgroundColor: ["#160c2b", "#160c2b"] }, { duration: total, pseudoElement: "::view-transition" });
    await giro.finished;
  } catch { /* Se bloqueó el teléfono a media vuelta: la pantalla ya está derecha. */ } finally {
    window.removeEventListener("pointerdown", enderezar);
    window.removeEventListener("keydown", enderezar);
  }
}

/** Broma del Día de los Inocentes: una vez por aparato, en la portada y nunca en la demo. */
export function Inocentes({ nombre }: { nombre?: string }) {
  const marca = useRef<HTMLSpanElement>(null);
  const girando = useRef(false);
  const [descubierta, setDescubierta] = useState(false);
  const primero = nombre?.trim().split(/\s+/)[0];

  const voltear = useCallback(async () => {
    if (girando.current) return;
    girando.current = true;
    setDescubierta(false);
    await ponerDeCabeza();
    girando.current = false;
    setDescubierta(true);
  }, []);

  useEffect(() => {
    let id = 0;
    const intentar = () => {
      window.clearInterval(id);
      if (document.visibilityState !== "visible" || quieto() || hayPistaDeDemo()) return;
      if (typeof document.startViewTransition !== "function") return;
      if (todayInMonterrey().toISOString().slice(0, 10) !== DIA) return;
      try { if (localStorage.getItem(LLAVE) === "1") return; } catch { return; }
      let intentos = 60;
      id = window.setInterval(() => {
        const banda = marca.current?.closest("[data-temporada]");
        if (banda && pantallaLibre(banda)) {
          window.clearInterval(id);
          try { localStorage.setItem(LLAVE, "1"); } catch { return; }
          void voltear();
        } else if (--intentos <= 0) window.clearInterval(id);
      }, 1000);
    };
    intentar();
    // Quien dejó la app abierta desde ayer también vuelve hoy.
    document.addEventListener("visibilitychange", intentar);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", intentar);
    };
  }, [voltear]);

  return (
    <>
      <span ref={marca} hidden />
      {descubierta && (
        <Capa>
          <div className={styles.fondo} data-inocentes="" onClick={() => setDescubierta(false)}>
            <div className={styles.tarjeta} role="dialog" aria-modal="true" aria-labelledby="inocentes-titulo" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") setDescubierta(false); }}>
              <svg className={styles.paloma} viewBox="0 0 160 120" aria-hidden="true">
                <path fill="#b69cff" d="M74 62 52 6l46 40z" />
                <path fill="#8b5cf6" d="M74 62 98 46l10 22z" />
                <path fill="#efe8ff" d="M74 62 24 24l22 50z" />
                <path fill="#d5c5ff" d="M46 74 74 62l34 6-26 32z" />
                <path fill="#a384fb" d="M46 74 8 88l38 8 36 4z" />
                <path fill="#efe8ff" d="M98 46l26-12 6 14-22 20z" />
                <path fill="#ffb020" d="M124 34l22 10-16 4z" />
                <circle cx="120" cy="44" r="2.6" fill="#22133f" />
              </svg>
              <h2 id="inocentes-titulo">¡Inocente palomita{primero ? `, ${primero}` : ""}!</h2>
              <p>Tu teléfono está bien y Clarvex también. ¡Feliz Día de los Inocentes!</p>
              <button type="button" className={styles.seguir} autoFocus onClick={() => setDescubierta(false)}>Jaja, seguir</button>
              <button type="button" className={styles.otra} onClick={() => void voltear()}>Voltear otra vez</button>
            </div>
          </div>
        </Capa>
      )}
      <Capa><Confetti show={descubierta} /></Capa>
    </>
  );
}
