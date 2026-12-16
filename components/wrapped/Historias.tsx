"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { LETRAS, POSICIONES, VISTA_PALABRA } from "@/lib/marca";
import { MESES, type Wrapped } from "@/lib/wrapped-textos";
import styles from "./Wrapped.module.css";

type Pantalla = { id: string; tono: "noche" | "violeta" | "lila"; contenido: React.ReactNode };

const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-MX")}`;
const numero = (n: number) => n.toLocaleString("es-MX");
const cuantos = (n: number, uno: string, varios: string) => `${numero(n)} ${n === 1 ? uno : varios}`;
const fecha = (iso: string) => `${Number(iso.slice(8))} de ${MESES[Number(iso.slice(5, 7)) - 1]}`;
const lista = (meses: number[]) => meses.length === 1
  ? MESES[meses[0]]
  : `${meses.slice(0, -1).map((m) => MESES[m]).join(", ")} y ${MESES[meses[meses.length - 1]]}`;

/** Solo las pantallas que tienen dato detrás. */
function pantallas(w: Wrapped): Pantalla[] {
  const lista_: Pantalla[] = [{
    id: "portada", tono: "noche", contenido: <>
      <h1 className={styles.titulo}>{w.nombre}, este fue tu año en la tienda.</h1>
      <p className={styles.cifra}>{w.anio}</p>
      <p className={styles.texto}>{w.parcial ? `Contamos desde el ${fecha(w.desde)}, cuando empiezan tus ventas en Clarvex.` : "Toca para ver lo que lograste."}</p>
    </>
  }, {
    id: "venta", tono: "violeta", contenido: <>
      <h2 className={styles.titulo}>Vendiste</h2>
      <p className={styles.cifra} data-larga="">{pesos(w.venta.total)}</p>
      <p className={styles.texto}>en <strong>{cuantos(w.venta.dias, "día", "días")}</strong> con venta capturada{w.parcial ? `, desde el ${fecha(w.desde)}` : ""}.</p>
      {w.comparacion ? <p className={styles.texto}>
        En {lista(w.comparacion.meses)} vendiste <strong>{pesos(w.comparacion.actual)}</strong>. En los mismos meses de {w.anio - 1} fueron {pesos(w.comparacion.anterior)}
        {w.comparacion.cambio > 0 ? <>: creciste <strong>{w.comparacion.cambio} %</strong>.</> : "."}
      </p> : null}
    </>
  }];
  if (w.venta.piezas > 0 && w.venta.tickets > 0) lista_.push({
    id: "piezas", tono: "lila", contenido: <>
      <h2 className={styles.titulo}>Por tus manos pasaron</h2>
      <p className={styles.cifra}>{numero(w.venta.piezas)}</p>
      <p className={styles.texto}>{w.venta.piezas === 1 ? "pieza" : "piezas"}, en <strong>{cuantos(w.venta.tickets, "ticket", "tickets")}</strong>.</p>
      {w.mejorDia ? <p className={styles.texto}>Tu mejor día fue el <strong>{fecha(w.mejorDia.fecha)}</strong>: {pesos(w.mejorDia.venta)}.</p> : null}
    </>
  });
  if (w.mejorMes) {
    const mejor = w.mejorMes;
    lista_.push({
      id: "mes", tono: "noche", contenido: <>
        <h2 className={styles.titulo}>Tu mejor mes fue {MESES[mejor.mes]}</h2>
        <p className={styles.cifra} data-larga="">{pesos(mejor.venta)}</p>
        <div className={styles.meses} role="img" aria-label={w.meses.map((m) => `${MESES[m.mes]} ${pesos(m.venta)}`).join(", ")}>
          {w.meses.map((m, i) => (
            <span key={m.mes} className={styles.mes} data-mejor={m.mes === mejor.mes || undefined}>
              <span className={styles.barra} style={{ height: `${Math.max(3, (m.venta / mejor.venta) * 88)}%`, animationDelay: `${i * 45}ms` }} />
              {MESES[m.mes].slice(0, 3)}
            </span>
          ))}
        </div>
      </>
    });
  }
  if (w.asistencia) lista_.push({
    id: "asistencia", tono: "violeta", contenido: <>
      <h2 className={styles.titulo}>Llegaste a tiempo el</h2>
      <p className={styles.cifra}>{w.asistencia.puntualidad} %</p>
      <p className={styles.texto}>de <strong>{w.asistencia.jornadas} jornadas</strong> registradas desde el {fecha(w.asistencia.desde)}.</p>
      {w.asistencia.racha > 1 ? <p className={styles.texto}>Tu mejor racha: <strong>{w.asistencia.racha} jornadas seguidas</strong> sin un solo retardo.</p> : null}
    </>
  });
  if (w.lugar) lista_.push({
    id: "lugar", tono: "lila", contenido: <>
      <h2 className={styles.titulo}>Tu lugar en el equipo</h2>
      <p className={styles.cifra}>{w.lugar.puesto}.º</p>
      <p className={styles.texto}>de <strong>{w.lugar.de} asesores</strong>, por avance contra tu propia meta.</p>
      <p className={styles.texto}>Solo tú ves esta pantalla.</p>
    </>
  });
  lista_.push({
    id: "cierre", tono: "noche", contenido: <>
      <h2 className={styles.titulo}>Gracias por tu {w.anio}, {w.nombre}.</h2>
      <dl className={styles.resumen}>
        <div><dt>Venta</dt><dd>{pesos(w.venta.total)}</dd></div>
        {w.mejorMes ? <div><dt>Mejor mes</dt><dd>{MESES[w.mejorMes.mes]}</dd></div> : null}
        {w.asistencia ? <div><dt>Puntualidad</dt><dd>{w.asistencia.puntualidad} %</dd></div> : null}
        {w.lugar ? <div><dt>Lugar en el equipo</dt><dd>{w.lugar.puesto}.º de {w.lugar.de}</dd></div> : null}
      </dl>
    </>
  });
  return lista_;
}

export function Historias({ wrapped, onCerrar }: { wrapped: Wrapped; onCerrar: () => void }) {
  const todas = useMemo(() => pantallas(wrapped), [wrapped]);
  const [i, setI] = useState(0);
  const ultima = i === todas.length - 1;
  const avanzar = useCallback(() => setI((n) => Math.min(todas.length - 1, n + 1)), [todas.length]);
  const volver = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") avanzar();
      else if (e.key === "ArrowLeft") volver();
      else if (e.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [avanzar, volver, onCerrar]);

  // La palabra «clarvex» es la barra de avance: en la última, completa.
  const encendidas = Math.round(((i + 1) * LETRAS.length) / todas.length);
  const actual = todas[i];
  return (
    <main className={styles.historia} data-tono={actual.tono}>
      <header className={`${styles.cabecera} pt-safe`}>
        <svg viewBox={VISTA_PALABRA} height={26} role="img" aria-label={`Pantalla ${i + 1} de ${todas.length}`}>
          {LETRAS.map((l, n) => (
            <path key={n} d={l.d} fillRule="evenodd" fill="currentColor" transform={`translate(${POSICIONES[n]} 0)`} className={styles.letra} data-encendida={n < encendidas || undefined} />
          ))}
        </svg>
        <button type="button" className={styles.cerrar} onClick={onCerrar} aria-label="Cerrar"><X size={24} /></button>
      </header>
      {/* Tocar la pantalla también avanza; los botones de abajo son el camino accesible. */}
      <span aria-hidden className={`${styles.lado} ${styles.atras}`} onClick={volver} />
      <span aria-hidden className={`${styles.lado} ${styles.adelante}`} onClick={avanzar} />
      <section key={actual.id} className={styles.cuerpo} aria-live="polite">{actual.contenido}</section>
      <footer className={styles.pie}>
        {i > 0 ? <button type="button" className={styles.boton} onClick={volver}>Anterior</button> : null}
        <button type="button" className={`${styles.boton} ${styles.principal}`} onClick={ultima ? onCerrar : avanzar}>{ultima ? "Terminar" : i === 0 ? "Empezar" : "Siguiente"}</button>
      </footer>
    </main>
  );
}
