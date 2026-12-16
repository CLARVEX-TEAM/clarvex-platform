/**
 * La marca de Clarvex: siete letras, una por día de la semana de la tienda.
 * Domingo es la «c» y lunes la «l»; se enciende la de hoy.
 *
 * ⚠️ Única copia del dibujo. La usan la app, las imágenes del bot y los íconos
 * (`scripts/generate-icons.ts`). Cada letra se dibuja en un alto de 100.
 */
export const MARCA = { tinta: "#1B1035", hoy: "#FF4A1C", lila: "#C9B6FF", blanco: "#FFFFFF" } as const;

type Letra = { d: string; ancho: number; aire: number };
export const LETRAS: readonly Letra[] = [
  { d: "M102 0 H50 A50 50 0 0 0 50 100 H102 V64 H50 A14 14 0 0 1 50 36 H102 Z", ancho: 102, aire: 12 },
  { d: "M0 0 H36 V46 A18 18 0 0 0 54 64 H76 V100 H50 A50 50 0 0 1 0 50 Z", ancho: 76, aire: 8 },
  { d: "M51.5 -1.5 A51.5 51.5 0 0 0 51.5 101.5 H103 V50 A51.5 51.5 0 0 0 51.5 -1.5 Z M51.5 33 A17 17 0 1 1 51.4 33 Z", ancho: 103, aire: 13 },
  { d: "M0 100 V50 A50 50 0 0 1 50 0 H88 V36 H52 A16 16 0 0 0 36 52 V100 Z", ancho: 88, aire: 6 },
  { d: "M0 0 H37 L52.54 58 L68.08 0 H105.08 L78.29 100 H26.79 Z", ancho: 105.08, aire: 4 },
  { d: "M51.5 -1.5 A51.5 51.5 0 0 1 103 50 V59 H36.5 A17 17 0 0 0 51.5 69 H99.4 A51.5 51.5 0 1 1 51.5 -1.5 Z M36 42 H67 A17 17 0 0 0 36 42 Z", ancho: 103, aire: 11 },
  { d: "M0 0 H22 A29 29 0 0 0 80 0 H102 V21 A29 29 0 0 0 102 79 V100 H80 A29 29 0 0 0 22 100 H0 V79 A29 29 0 0 0 0 21 Z", ancho: 102, aire: 0 }
];

/** Dónde empieza cada letra dentro de la palabra. */
export const POSICIONES = LETRAS.map((_, i) => LETRAS.slice(0, i).reduce((x, l) => x + l.ancho + l.aire, 0));
export const ANCHO_PALABRA = Math.ceil(POSICIONES[6] + LETRAS[6].ancho);
export const VISTA_PALABRA = `0 -2 ${ANCHO_PALABRA} 104`;

/** La «x», que es el ícono de la app. */
export const LETRA_X = LETRAS[6].d;

/** El ícono de Clarvex One: siete puntos que dibujan un 7, de domingo a sábado. En un lienzo de 256. */
export const PUNTOS_DEL_SIETE = [[0, 0], [1, 0], [2, 0], [3, 0], [2.52, 1], [2.04, 2], [1.56, 3]].map(([x, y]) => ({
  x: +(128 + (x - 1.5) * 62).toFixed(1),
  y: +(128 + (y - 1.5) * 62).toFixed(1)
}));

/** 0 = domingo … 6 = sábado, en la hora de la tienda. */
export function diaDeMarca(ahora: Date = new Date()): number {
  const dia = new Intl.DateTimeFormat("en-US", { timeZone: "America/Monterrey", weekday: "short" }).format(ahora);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(dia);
}
