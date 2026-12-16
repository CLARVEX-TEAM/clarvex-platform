import { LETRAS } from "@/lib/marca";
import { MESES, type Wrapped } from "@/lib/wrapped-textos";
import styles from "./Wrapped.module.css";

/**
 * El dibujo de cada pantalla sale de una letra de la marca, en su orden:
 * c, l, a, r, v, e, x. Donde hay un dato que dibujar, el dibujo ES el dato.
 */
const C = 0, L = 1, A = 2, E = 5, X = 6;
const NOCHE = "#1b1035", VIOLETA = "#794ae0", HONDO = "#4c2a9c", LILA = "#c9b6ff", NARANJA = "#ff4a1c", BLANCO = "#fff";
const retraso = (ms: number) => ({ animationDelay: `${ms}ms` });

/** La misma letra, una dentro de otra. Cada copia entra y luego se mece a su ritmo. */
function Eco({ letra, colores, className }: { letra: number; colores: string[]; className?: string }) {
  const { d, ancho } = LETRAS[letra];
  return (
    <svg viewBox="-60 -60 120 120" className={className} aria-hidden>
      {colores.map((color, i) => (
        <g key={i} transform={`scale(${1 - i * (0.86 / colores.length)})`}>
          <g className={styles.ecoEntra} style={retraso(120 + i * 90)}>
            <g className={styles.ecoGira} style={{ animationDuration: `${7 + i * 1.3}s`, animationDirection: i % 2 ? "alternate-reverse" : "alternate" }}>
              <path d={d} fill={color} fillRule="evenodd" transform={`translate(${-ancho / 2} -50)`} />
            </g>
          </g>
        </g>
      ))}
    </svg>
  );
}

export const EscenaPortada = () => <Eco letra={C} colores={[HONDO, VIOLETA, LILA, NARANJA, NOCHE, VIOLETA, LILA]} className={styles.ecoGrande} />;

/** Una escalera de eles que sube, como la venta. */
export function EscenaVenta() {
  const colores = [HONDO, LILA, NARANJA, BLANCO];
  return (
    <svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" className={styles.lienzo} aria-hidden>
      {colores.map((color, i) => (
        <g key={i} transform={`translate(${-14 + i * 96} ${222 - i * 72}) scale(1.78)`}>
          <path className={styles.sube} style={retraso(150 + i * 130)} d={LETRAS[L].d} fill={color} />
        </g>
      ))}
    </svg>
  );
}

/** Piezas que caen y se acomodan. */
export function EscenaPiezas() {
  const colores = [NOCHE, VIOLETA, BLANCO, NARANJA, HONDO];
  return (
    <svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMax slice" className={styles.lienzo} aria-hidden>
      {Array.from({ length: 25 }, (_, i) => {
        const columna = i % 5, fila = Math.floor(i / 5);
        // Las de abajo caen primero; el desorden es fijo para que no salte.
        const orden = (4 - fila) * 170 + ((columna * 7 + fila * 3) % 5) * 60;
        return (
          <g key={i} transform={`translate(${6 + columna * 80} ${6 + fila * 80}) scale(0.68)`}>
            <path className={styles.cae} style={retraso(100 + orden)} d={LETRAS[(columna * 2 + fila * 3) % 7 === 0 ? X : A].d} fillRule="evenodd" fill={colores[(columna * 2 + fila) % 5]} />
          </g>
        );
      })}
    </svg>
  );
}

export function EscenaMeses({ meses, mejor }: { meses: Wrapped["meses"]; mejor: { mes: number; venta: number } }) {
  return (
    <div className={styles.meses} role="img" aria-label={meses.map((m) => `${MESES[m.mes]} $${Math.round(m.venta).toLocaleString("es-MX")}`).join(", ")}>
      {meses.map((m, i) => {
        const gana = m.mes === mejor.mes;
        return (
          <span key={m.mes} className={styles.mes} data-mejor={gana || undefined}>
            <span className={styles.barra} style={{ height: `${Math.max(4, (m.venta / mejor.venta) * 90)}%`, ...retraso(gana ? 250 + meses.length * 70 : 200 + i * 70) }} />
            {MESES[m.mes].slice(0, 3)}
          </span>
        );
      })}
    </div>
  );
}

/** Un punto por jornada. Los que faltan para el 100 % quedan apagados. */
export function EscenaJornadas({ jornadas, puntuales }: { jornadas: number; puntuales: number }) {
  const columnas = Math.ceil(Math.sqrt(jornadas * 1.15));
  const filas = Math.ceil(jornadas / columnas);
  return (
    <svg viewBox={`0 0 ${columnas} ${filas}`} className={styles.jornadas} role="img" aria-label={`${puntuales} de ${jornadas} jornadas a tiempo`}>
      {Array.from({ length: jornadas }, (_, i) => {
        const x = i % columnas, y = Math.floor(i / columnas);
        const aTiempo = i < puntuales;
        return <circle key={i} className={aTiempo ? styles.punto : undefined} style={retraso(150 + (x + y) * 45)} cx={x + 0.5} cy={y + 0.5} r={aTiempo ? 0.36 : 0.16} fill={aTiempo ? ((x + y) % 5 === 0 ? NARANJA : (x + y) % 5 === 2 ? LILA : BLANCO) : LILA} />;
      })}
    </svg>
  );
}

/** Un escalón por asesor, sin decir de quién es cada uno: solo el tuyo lleva número. */
export function EscenaLugar({ puesto, de }: { puesto: number; de: number }) {
  return (
    <div className={styles.escalones} aria-hidden>
      {Array.from({ length: de }, (_, i) => {
        const tuyo = i + 1 === puesto;
        return (
          <span key={i} className={styles.escalon} data-tuyo={tuyo || undefined} style={{ height: `${100 - i * (62 / de)}%`, ...retraso(tuyo ? 250 + de * 110 : 150 + (de - i) * 110) }}>
            {tuyo && de <= 5 ? <Eco letra={E} colores={[NOCHE, NARANJA, BLANCO]} className={styles.ecoEscalon} /> : null}
          </span>
        );
      })}
    </div>
  );
}

export const EscenaCierre = () => <Eco letra={X} colores={[HONDO, VIOLETA, LILA, NARANJA, NOCHE]} className={styles.ecoCierre} />;

export const EcoTarjeta = ({ className }: { className?: string }) => <Eco letra={C} colores={[HONDO, VIOLETA, LILA, NARANJA]} className={className} />;
