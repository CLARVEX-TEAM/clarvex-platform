"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, X } from "lucide-react";
import { LETRAS, POSICIONES, VISTA_PALABRA } from "@/lib/marca";
import { MESES, type Wrapped } from "@/lib/wrapped-textos";
import { EscenaCierre, EscenaJornadas, EscenaLugar, EscenaMeses, EscenaMonedas, EscenaPiezas, EscenaPortada, EscenaVenta } from "./Escenas";
import styles from "./Wrapped.module.css";

type Tono = "noche" | "violeta" | "lila" | "naranja";
type Pantalla = { id: string; tono: Tono; escena: React.ReactNode; texto: React.ReactNode };

/** Sostener más que esto es pausar, no tocar. */
const TOQUE_MS = 280;

const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-MX")}`;
const numero = (n: number) => Math.round(n).toLocaleString("es-MX");
const cuantos = (n: number, uno: string, varios: string) => `${numero(n)} ${n === 1 ? uno : varios}`;
const fecha = (iso: string) => `${Number(iso.slice(8))} de ${MESES[Number(iso.slice(5, 7)) - 1]}`;
const corrida = (meses: number[]) => meses.length > 2 && meses[meses.length - 1] - meses[0] === meses.length - 1;
const lista = (meses: number[]) => meses.length === 1
  ? `En ${MESES[meses[0]]}`
  : corrida(meses)
  ? `De ${MESES[meses[0]]} a ${MESES[meses[meses.length - 1]]}`
  : `En ${meses.slice(0, -1).map((m) => MESES[m]).join(", ")} y ${MESES[meses[meses.length - 1]]}`;

/** Cada palabra sube desde su propio renglón. */
function Titulo({ children, nivel: Nivel = "h2" }: { children: string; nivel?: "h1" | "h2" }) {
  return (
    <Nivel className={styles.titulo} aria-label={children}>
      {children.split(" ").map((palabra, i) => (
        <span key={i} aria-hidden className={styles.renglon}><span style={{ animationDelay: `${260 + i * 55}ms` }}>{palabra}</span>{" "}</span>
      ))}
    </Nivel>
  );
}

/** Cuenta desde cero. El lector de pantalla recibe solo la cifra final. */
function Cifra({ valor, formato = numero, larga }: { valor: number; formato?: (n: number) => string; larga?: boolean }) {
  const [visto, setVisto] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setVisto(valor); return; }
    let cuadro = 0;
    const inicio = performance.now() + 350;
    const paso = (ahora: number) => {
      const t = Math.min(1, Math.max(0, (ahora - inicio) / 1500));
      setVisto(t === 1 ? valor : valor * (1 - (1 - t) ** 4));
      if (t < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [valor]);
  return (
    <p className={styles.cifra} data-larga={larga || undefined}>
      <span className="sr-only">{formato(valor)}</span><span aria-hidden>{formato(visto)}</span>
    </p>
  );
}

const Palabra = () => LETRAS.map((l, n) => <path key={n} d={l.d} transform={`translate(${POSICIONES[n]} 0)`} fillRule="evenodd" fill="currentColor" />);

/** Solo las pantallas que tienen dato detrás. */
function pantallas(w: Wrapped): Pantalla[] {
  const comisionDelMejor = w.comision?.meses.find((m) => m.mes === w.mejorMes?.mes);
  const salida: Pantalla[] = [{
    id: "portada", tono: "noche", escena: <EscenaPortada />, texto: <>
      <Titulo nivel="h1">{`${w.nombre}, este fue tu ${w.anio}`}</Titulo>
      <p className={styles.texto}>{w.parcial ? `Contamos desde el ${fecha(w.desde)}, cuando empiezan tus ventas en Clarvex.` : "Todo lo que lograste en la tienda."}</p>
    </>
  }, {
    id: "venta", tono: "violeta", escena: <EscenaVenta />, texto: <>
      <Titulo>Vendiste</Titulo>
      <Cifra valor={w.venta.total} formato={pesos} larga />
      <p className={styles.texto}>en <strong>{cuantos(w.venta.dias, "día", "días")}</strong> con venta capturada{w.parcial ? `, desde el ${fecha(w.desde)}` : ""}.</p>
      {w.comparacion ? <p className={styles.texto}>
        {lista(w.comparacion.meses)} vendiste <strong>{pesos(w.comparacion.actual)}</strong>. En los mismos meses de {w.anio - 1} fueron {pesos(w.comparacion.anterior)}
        {w.comparacion.cambio > 0 ? <>: creciste <strong>{w.comparacion.cambio} %</strong>.</> : "."}
      </p> : null}
    </>
  }];
  if (w.venta.piezas > 0 && w.venta.tickets > 0) salida.push({
    id: "piezas", tono: "lila", escena: <EscenaPiezas />, texto: <>
      <Titulo>Por tus manos pasaron</Titulo>
      <Cifra valor={w.venta.piezas} />
      <p className={styles.texto}>{w.venta.piezas === 1 ? "pieza" : "piezas"}, en <strong>{cuantos(w.venta.tickets, "ticket", "tickets")}</strong>.{w.mejorDia ? <> Tu mejor día fue el <strong>{fecha(w.mejorDia.fecha)}</strong>, con {pesos(w.mejorDia.venta)}.</> : null}</p>
    </>
  });
  if (w.mejorMes) salida.push({
    id: "mes", tono: "noche", escena: <EscenaMeses meses={w.meses} mejor={w.mejorMes} />, texto: <>
      <Titulo>{`Tu mejor mes fue ${MESES[w.mejorMes.mes]}`}</Titulo>
      <Cifra valor={w.mejorMes.venta} formato={pesos} larga />
      <p className={styles.texto}>es lo que <strong>vendiste</strong> ese mes.{comisionDelMejor ? <> De comisión ganaste <strong>{pesos(comisionDelMejor.monto)}</strong>.</> : null}</p>
    </>
  });
  if (w.comision) salida.push({
    id: "comision", tono: "naranja", escena: <EscenaMonedas meses={w.comision.meses} mejor={w.comision.mejor} />, texto: <>
      <Titulo>En total ganaste de comisión</Titulo>
      <Cifra valor={w.comision.total} formato={pesos} larga />
      <p className={styles.texto}>{w.comision.meses[0].mes === w.meses[0]?.mes ? "Desde que tienes ventas en Clarvex: " : ""}{w.comision.meses.length > 1 ? `de ${MESES[w.comision.meses[0].mes]} a ${MESES[w.comision.meses[w.comision.meses.length - 1].mes]}` : MESES[w.comision.meses[0].mes]}.{w.comision.meses.length > 1 ? <> Tu mejor mes: <strong>{MESES[w.comision.mejor.mes]}</strong>, con <strong>{pesos(w.comision.mejor.monto)}</strong>.</> : null}</p>
      <p className={`${styles.texto} ${styles.nota}`}>Estimado de Clarvex con los meses ya cerrados. Lo que vale es tu recibo de nómina. Solo tú lo ves.</p>
    </>
  });
  if (w.asistencia) salida.push({
    id: "asistencia", tono: "violeta", escena: <EscenaJornadas jornadas={w.asistencia.jornadas} puntuales={w.asistencia.puntuales} />, texto: <>
      <Titulo>Llegaste a tiempo el</Titulo>
      <Cifra valor={w.asistencia.puntualidad} formato={(n) => `${Math.floor(n)} %`} />
      <p className={styles.texto}>de <strong>{w.asistencia.jornadas} jornadas</strong>, desde el {fecha(w.asistencia.desde)}.{w.asistencia.racha > 1 ? <> Tu mejor racha: <strong>{w.asistencia.racha} seguidas</strong> sin un retardo.</> : null}</p>
    </>
  });
  if (w.lugar) salida.push({
    id: "lugar", tono: "lila", escena: <EscenaLugar {...w.lugar} />, texto: <>
      <Titulo>Tu lugar en el equipo</Titulo>
      <p className={`${styles.cifra} ${styles.salta}`}>{w.lugar.puesto}.º</p>
      <p className={styles.texto}>de <strong>{w.lugar.de} asesores</strong>, por avance contra tu propia meta. Solo tú ves esta pantalla.</p>
    </>
  });
  salida.push({
    id: "cierre", tono: "noche", escena: <EscenaCierre />, texto: <>
      <Titulo>{`Gracias por tu ${w.anio}, ${w.nombre}`}</Titulo>
      <dl className={styles.resumen}>
        <div><dt>Vendiste</dt><dd>{pesos(w.venta.total)}</dd></div>
        {w.comision ? <div><dt>Comisión total</dt><dd>{pesos(w.comision.total)}</dd></div> : null}
        {w.mejorMes ? <div><dt>Tu mejor mes de venta</dt><dd>{MESES[w.mejorMes.mes]}</dd></div> : null}
        {w.asistencia ? <div><dt>Puntualidad</dt><dd>{w.asistencia.puntualidad} %</dd></div> : null}
        {w.lugar ? <div><dt>Lugar en el equipo</dt><dd>{w.lugar.puesto}.º de {w.lugar.de}</dd></div> : null}
      </dl>
    </>
  });
  return salida;
}

export function Historias({ wrapped, onCerrar }: { wrapped: Wrapped; onCerrar: () => void }) {
  const todas = useMemo(() => pantallas(wrapped), [wrapped]);
  const [{ i, fondo }, setPaso] = useState<{ i: number; fondo: Tono }>({ i: 0, fondo: "noche" });
  const [pausada, setPausada] = useState(false);
  const [sostenida, setSostenida] = useState(false);
  const desde = useRef(0);
  const ultima = i === todas.length - 1;

  // El fondo anterior se queda detrás mientras el nuevo se abre en círculo.
  const ir = useCallback((a: (n: number) => number) => setPaso((p) => {
    const n = Math.min(todas.length - 1, Math.max(0, a(p.i)));
    return n === p.i ? p : { i: n, fondo: todas[p.i].tono };
  }), [todas]);
  const avanzar = useCallback(() => ir((n) => n + 1), [ir]);
  const volver = useCallback(() => ir((n) => n - 1), [ir]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") avanzar();
      else if (e.key === "ArrowLeft") volver();
      else if (e.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [avanzar, volver, onCerrar]);

  const sostener = {
    onPointerDown: () => { desde.current = performance.now(); setSostenida(true); },
    onPointerUp: () => setSostenida(false),
    onPointerCancel: () => setSostenida(false),
    onPointerLeave: () => setSostenida(false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault()
  };
  // Con teclado no hubo pointerdown: `detail` es 0 y siempre cuenta como toque.
  const tocar = (accion: () => void) => (e: React.MouseEvent) => {
    if (e.detail === 0 || performance.now() - desde.current < TOQUE_MS) accion();
  };

  const actual = todas[i];
  const corre = i > 0 && !ultima;
  return (
    <main className={styles.historia} data-tono={fondo} data-quieta={pausada || sostenida || undefined}>
      <section key={actual.id} className={styles.escena} data-tono={actual.tono} data-id={actual.id}>
        <div className={styles.arte}>{actual.escena}</div>
        <div className={styles.letrero} aria-live="polite">{actual.texto}</div>
      </section>

      {i > 0 ? <button type="button" className={`${styles.lado} ${styles.atras}`} aria-label="Anterior" {...sostener} onClick={tocar(volver)} /> : null}
      {ultima ? null : <button type="button" className={`${styles.lado} ${styles.adelante}`} aria-label="Siguiente" {...sostener} onClick={tocar(avanzar)} />}

      <header className={`${styles.cabecera} pt-safe`} data-tono={actual.tono}>
        {/* La palabra «clarvex» es la barra de avance: cuando el tramo de esta
            pantalla termina de llenarse, pasa a la siguiente. */}
        <svg viewBox={VISTA_PALABRA} height={26} role="img" aria-label={`Pantalla ${i + 1} de ${todas.length}`}>
          <g opacity={0.28}><Palabra /></g>
          <g
            key={i}
            className={corre ? `${styles.llena} ${styles.llenando}` : styles.llena}
            style={{ "--de": `${100 - (i / todas.length) * 100}%`, "--a": `${100 - ((i + 1) / todas.length) * 100}%` } as React.CSSProperties}
            onAnimationEnd={corre ? avanzar : undefined}
          ><Palabra /></g>
        </svg>
        <span className="flex">
          {corre ? <button type="button" className={`${styles.icono} ${styles.pausa}`} onClick={() => setPausada((p) => !p)} aria-label={pausada ? "Reanudar" : "Pausar"}>{pausada ? <Play size={22} /> : <Pause size={22} />}</button> : null}
          <button type="button" className={styles.icono} onClick={onCerrar} aria-label="Cerrar"><X size={24} /></button>
        </span>
      </header>

      {i === 0 || ultima ? <footer className={styles.pie}>
        {ultima ? <button type="button" className={styles.boton} onClick={() => ir(() => 0)}>Ver otra vez</button> : null}
        <button type="button" className={`${styles.boton} ${styles.principal}`} onClick={ultima ? onCerrar : avanzar}>{ultima ? "Terminar" : "Empezar"}</button>
      </footer> : null}
    </main>
  );
}
