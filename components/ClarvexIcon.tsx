import { LETRA_X, MARCA } from "@/lib/marca";

/** El ícono de la app: la «x» de Clarvex en blanco sobre naranja. `rounded` pone el fondo. */
export function ClarvexIcon({ size = 56, rounded = true }: { size?: number; rounded?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Clarvex">
      {rounded ? <rect width="256" height="256" rx="58" fill={MARCA.hoy} /> : null}
      <path
        d={LETRA_X}
        transform={rounded ? "translate(48 49.6) scale(1.568)" : "translate(5 8) scale(2.4)"}
        fill={rounded ? MARCA.blanco : "currentColor"}
      />
    </svg>
  );
}
