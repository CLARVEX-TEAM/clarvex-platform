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

function Orbit() {
  const id = useId();
  return (
    <svg className={styles.orbit} viewBox="-120 -120 240 240" aria-hidden="true">
      <defs>
        <linearGradient id={id + "ice"} x2="1" y2="1">
          <stop stopColor="white" />
          <stop offset=".6" stopColor="#a6e5ff" />
          <stop offset="1" stopColor="#5184fa" />
        </linearGradient>
        <radialGradient id={id + "star"}>
          <stop stopColor="white" />
          <stop offset=".22" stopColor="#70dcff" />
          <stop offset="1" stopColor="#0095ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className={styles.ring}>
        <g fill="none">
          <circle r="116" stroke="#9ac4ff" opacity=".15" />
          <circle r="102" pathLength="84" strokeDasharray=".12 .88" strokeWidth="3" stroke="#88baff" opacity=".55" />
          <circle r="100" pathLength="12" strokeDasharray=".02 .98" strokeWidth="7" stroke="#88baff" />
          <circle r="84" stroke="#96bbff" opacity=".4" />
          <path d="M-72 43 A84 84 0 0 1 43 -72" stroke={`url(#${id}ice)`} strokeWidth="2.2" />
        </g>
        <circle cx="43" cy="-72" r="13" fill={`url(#${id}star)`} />
        <circle cx="43" cy="-72" r="3.8" fill="white" />
        <circle cx="-43" cy="72" r="2.3" fill="#b1daff" />
      </g>
      <g className={styles.emblem}>
        <path d={CLARVEX_C_PATH} transform="translate(-87 -87) scale(.34)" fillRule="evenodd" fill={`url(#${id}ice)`} />
      </g>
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
      <div className={styles.art}><Fold /><Orbit /></div>
      <div className={styles.word}>CLARVEX <span>TEAM</span></div>
    </div>
  );
}
