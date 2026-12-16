"use client";

import { useEffect, useState } from "react";
import { LETRAS, MARCA, POSICIONES, VISTA_PALABRA, diaDeMarca } from "@/lib/marca";

/**
 * La palabra «clarvex» con la letra de hoy encendida. Toma el color del texto.
 *
 * El día se decide al montar y no en el servidor: estas pantallas se generan al
 * compilar, y saldría encendida la letra del día del despliegue.
 */
export function MarcaClarvex({ alto = 20, className }: { alto?: number; className?: string }) {
  const [hoy, setHoy] = useState(-1);
  useEffect(() => {
    const mirar = () => setHoy(diaDeMarca());
    mirar();
    // La app se queda abierta de un día para otro.
    document.addEventListener("visibilitychange", mirar);
    return () => document.removeEventListener("visibilitychange", mirar);
  }, []);
  return (
    <svg viewBox={VISTA_PALABRA} height={alto} role="img" aria-label="Clarvex" className={className} style={{ width: "auto" }}>
      {LETRAS.map((l, i) => (
        <path key={i} d={l.d} transform={`translate(${POSICIONES[i]} 0)`} fillRule="evenodd" fill={i === hoy ? MARCA.hoy : "currentColor"} />
      ))}
    </svg>
  );
}
