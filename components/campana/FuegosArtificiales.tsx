"use client";

import { useEffect, useRef } from "react";
import styles from "./NocheDeTienda.module.css";

const COLORES = ["#ffcc57", "#fff1c9", "#ff7a4d", "#c9b6ff", "#ffffff"];

type Chispa = { x: number; y: number; vx: number; vy: number; vida: number; color: string };

/** `duracion` en milisegundos: el festejo largo es solo el día 1. Fuegos dentro de la banda del saludo: no tapan la venta ni reciben toques. */
export function FuegosArtificiales({ duracion }: { duracion: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const lienzo = ref.current;
    const ctx = lienzo?.getContext("2d");
    if (!lienzo || !ctx || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const escala = Math.min(window.devicePixelRatio || 1, 2);
    const ancho = lienzo.clientWidth;
    const alto = lienzo.clientHeight;
    lienzo.width = ancho * escala;
    lienzo.height = alto * escala;
    ctx.scale(escala, escala);

    let chispas: Chispa[] = [];
    let siguiente = 0;
    let anterior = performance.now();
    const inicio = anterior;
    let cuadro = 0;

    const pintar = (t: number) => {
      const dt = Math.min((t - anterior) / 1000, 0.05);
      anterior = t;
      if (t - inicio < duracion && t >= siguiente) {
        siguiente = t + 260 + Math.random() * 340;
        const x = ancho * (0.06 + Math.random() * 0.88);
        const y = alto * (0.12 + Math.random() * 0.4);
        const color = COLORES[Math.floor(Math.random() * COLORES.length)];
        for (let i = 0; i < 30; i++) {
          const a = (i / 30) * Math.PI * 2;
          const v = 34 + Math.random() * 34;
          chispas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vida: 1, color });
        }
      }
      ctx.clearRect(0, 0, ancho, alto);
      chispas = chispas.filter((c) => c.vida > 0);
      for (const c of chispas) {
        c.vida -= dt * 0.85;
        c.vx *= 1 - dt * 1.4;
        c.vy = c.vy * (1 - dt * 1.4) + 22 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        ctx.globalAlpha = Math.max(0, c.vida);
        ctx.strokeStyle = c.color;
        ctx.lineWidth = 1.8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(c.x - c.vx * 0.07, c.y - c.vy * 0.07);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (t - inicio < duracion || chispas.length) cuadro = requestAnimationFrame(pintar);
    };
    cuadro = requestAnimationFrame(pintar);
    return () => cancelAnimationFrame(cuadro);
  }, [duracion]);

  return <canvas ref={ref} aria-hidden="true" className={styles.fuegos} />;
}
