"use client";

import { useEffect, useId, useLayoutEffect, useState } from "react";
import { CLARVEX_C_PATH } from "./ClarvexIcon";
import styles from "./BrandIntro.module.css";

const folds = [
  "M0 0H512V175L255 267 0 139Z",
  "M0 132L257 264V512H0Z",
  "M253 267L512 147V512H253Z"
];

function Fold() {
  const id = useId();
  return (
    <svg className={styles.fold} viewBox="0 0 512 512" aria-hidden="true">
      <defs>
        {folds.map((d, i) => <clipPath key={d} id={id + i}><path d={d} /></clipPath>)}
      </defs>
      {folds.map((d, i) => (
        <g key={d} className={styles.piece}>
          <path d={CLARVEX_C_PATH} fillRule="evenodd" fill={i === 1 ? "#dceaff" : "white"} clipPath={`url(#${id}${i})`} />
        </g>
      ))}
    </svg>
  );
}

export function BrandPoints({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg className={className} viewBox="0 0 512 512" aria-hidden="true">
      <defs>
        <linearGradient id={id + "light"} x1=".2" x2=".74" y1="0" y2="1">
          <stop stopColor="#edffff" />
          <stop offset=".42" stopColor="#87e4ff" />
          <stop offset="1" stopColor="#5386ff" />
        </linearGradient>
        {/* Una trama recortada por la C oficial. Solo se animan cuatro círculos. */}
        <pattern id={id + "dots"} width="40" height="40" x="6" y="6" patternUnits="userSpaceOnUse">
          <circle className={styles.dot} cx="10" cy="10" r="8.3" fill="white" />
          <circle className={styles.dot} cx="30" cy="10" r="8.3" fill="white" />
          <circle className={styles.dot} cx="10" cy="30" r="8.3" fill="white" />
          <circle className={styles.dot} cx="30" cy="30" r="8.3" fill="white" />
        </pattern>
        <mask id={id + "matrix"}>
          <rect width="512" height="512" fill={`url(#${id}dots)`} />
        </mask>
      </defs>
      <path d={CLARVEX_C_PATH} fillRule="evenodd" fill={`url(#${id}light)`} mask={`url(#${id}matrix)`} />
    </svg>
  );
}

export function BrandIntro({ splash = false }: { splash?: boolean }) {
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
    const timer = setTimeout(() => setPlay(false), 1250);
    return () => clearTimeout(timer);
  }, [play]);

  if (splash && !play) return null;
  return (
    <div
      className={splash ? styles.splash : styles.header}
      data-playing={play || undefined}
      onAnimationEnd={splash ? (event) => {
        if (event.target === event.currentTarget && !event.nativeEvent.pseudoElement) setPlay(false);
      } : undefined}
    >
      <div className={styles.art}><Fold /><BrandPoints className={styles.points} /></div>
      <div className={styles.word}>CLARVEX <span>TEAM</span></div>
    </div>
  );
}
