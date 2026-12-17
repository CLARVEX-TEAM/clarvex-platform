"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { MarcaClarvex } from "./MarcaClarvex";
import { useTemporada } from "@/components/campana/useTemporada";
import styles from "./BrandIntro.module.css";

export function BrandIntro({ splash = false }: { splash?: boolean }) {
  const fecha = useTemporada();
  const [play, setPlay] = useState(false);

  useLayoutEffect(() => {
    // La raíz puede redirigir al acceso. Una sola animación para ambas rutas.
    try {
      if (sessionStorage.getItem("clarvex-splash")) return;
      sessionStorage.setItem("clarvex-splash", "1");
    } catch { /* La cabecera también funciona sin almacenamiento. */ }
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlay(true);
  }, []);

  useEffect(() => {
    if (!play) return;
    // Respaldo si el navegador interrumpe la animación sin emitir animationend.
    const timer = setTimeout(() => setPlay(false), 2600);
    return () => clearTimeout(timer);
  }, [play]);

  if (splash && !play) return null;
  return (
    <div
      className={splash ? styles.splash : styles.header}
      data-temporada={fecha || undefined}
      data-playing={play || undefined}
      onAnimationEnd={splash ? (event) => {
        if (event.target === event.currentTarget && !event.nativeEvent.pseudoElement) setPlay(false);
      } : undefined}
    >
      {fecha && <span aria-hidden="true" className={styles.paisaje} />}
      <MarcaClarvex alto={48} className={styles.word} />
    </div>
  );
}
