"use client";

import { useEffect, useEffectEvent } from "react";
import { ClarvexIcon } from "@/components/ClarvexIcon";
import { useTemporada } from "@/components/campana/useTemporada";
import styles from "./PinSuccess.module.css";

export function PinSuccess({ name, onDone }: { name: string; onDone: () => void }) {
  const fecha = useTemporada();
  const firstName = name.trim().split(/\s+/)[0];
  const finish = useEffectEvent(onDone);

  useEffect(() => {
    // Independiente de animationend: sin CSS o en segundo plano también se avanza.
    const timer = window.setTimeout(() => finish(), 650);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <main className={styles.screen} data-temporada={fecha || undefined}>
      <div className={styles.art} aria-hidden="true">
        <ClarvexIcon size={128} />
        <ClarvexIcon size={128} />
        <div className={styles.badge}>
          <svg viewBox="0 0 24 24" width="66%" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path pathLength="1" d="m5 12 4.5 4.5L19 7" />
          </svg>
        </div>
      </div>
      <div role="status" className={styles.message}>
        <h1>{firstName ? `Hola, ${firstName}` : "Bienvenido"}</h1>
        <p>Acceso confirmado</p>
      </div>
    </main>
  );
}
