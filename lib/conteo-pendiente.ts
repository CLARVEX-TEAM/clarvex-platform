"use client";

import { useCallback, useEffect, useState } from "react";
import { leerTodo } from "@/lib/cola-almacen";
import { EVENTO_CAMBIO, EVENTO_ENTREGA, claveNueva, drenar, encolar } from "@/lib/cola-envio";
import type { Intencion } from "@/lib/captura-diferida";
import { entryReal, slotFilled, type SerializedEntry } from "@/lib/cycle-count";
import { summarize, type DailyRow, type DailySummary } from "@/lib/daily-count";

/**
 * Los marbetes contados que todavía no llegan al servidor.
 *
 * La captura se entrega por la cola de siempre. Aquí se guarda además una nota de
 * lo contado, para que la pantalla lo siga enseñando: en la APK la cola no
 * devuelve el contenido al listar.
 *
 * ⚠️ **La cola manda.** Una nota sin su operación en la cola ya se entregó, y se
 * borra. Nunca se decide al revés.
 */
type Slot = 1 | 2 | 3;
export type MarbetePendiente = {
  id: string;
  /** El conteo físico, o `diario:<sección>:<fecha>`. */
  conteo: string;
  /** Número de marbete. */
  numero: number;
  slot: Slot;
  piezas?: number;
  reason?: DailyRow["reason"];
  reasonRef?: string | null;
};

/** El mismo nombre está en `lib/copias-locales.ts`, que la borra al salir. */
const NOTAS = "clarvex-conteo-v1";

function leerNotas(): MarbetePendiente[] {
  try { return JSON.parse(localStorage.getItem(NOTAS) ?? "[]") as MarbetePendiente[]; } catch { return []; }
}
function escribirNotas(notas: MarbetePendiente[]): void {
  try { localStorage.setItem(NOTAS, JSON.stringify(notas)); } catch { /* sin espacio: la captura sigue en la cola */ }
}

export const conteoDiario = (section: string, date: string) => `diario:${section}:${date}`;

type Captura = Omit<MarbetePendiente, "id"> & { userId: string; intencion: Intencion };

/**
 * Deja la captura en la cola y trata de mandarla. `false` si el teléfono no pudo
 * ni guardarla: eso SIEMPRE se le dice a la persona.
 */
export async function guardarSinSenal(captura: Captura, destino: { tagId: string } | { section: string; date: string }): Promise<boolean> {
  const { conteo, numero, slot, piezas, reason, reasonRef, userId, intencion } = captura;
  const comun = { userId, slot, intencion, contadoEn: Date.now(), pieces: piezas };
  const datos = "tagId" in destino
    ? { tipo: "fisico", ...comun, countId: conteo, tagId: destino.tagId }
    : { tipo: "diario", ...comun, ...destino, number: numero, reason, reasonRef };
  const id = claveNueva();
  // La nota va primero: si se escribiera después, una entrega rápida la dejaría huérfana.
  escribirNotas([...leerNotas(), { id, conteo, numero, slot, piezas, reason, reasonRef }]);
  const guardada = await encolar({
    id,
    ruta: "/api/conteos/sin-senal",
    // Las piezas van en el texto: si el servidor la rechaza, el número no se pierde.
    etiqueta: piezas === undefined ? `Marbete ${numero}: motivo` : `Marbete ${numero}: ${piezas} pzas`,
    campos: [["datos", JSON.stringify(datos)]]
  });
  if (!guardada) escribirNotas(leerNotas().filter((nota) => nota.id !== id));
  else void drenar();
  return guardada;
}

/** Lo pendiente de este conteo. `alEntregar` corre cuando algo llegó al servidor. */
export function useConteoPendiente(conteo: string, alEntregar: () => void): MarbetePendiente[] {
  const [pendientes, setPendientes] = useState<MarbetePendiente[]>([]);
  const releer = useCallback(async () => {
    const notas = leerNotas();
    if (notas.length === 0) return setPendientes([]);
    const vivas = new Set((await leerTodo()).filter((op) => op.estado === "pendiente").map((op) => op.id));
    setPendientes(notas.filter((nota) => vivas.has(nota.id) && nota.conteo === conteo));
  }, [conteo]);

  useEffect(() => {
    void releer();
    const entregada = () => {
      void leerTodo().then((cola) => {
        const ids = new Set(cola.map((op) => op.id));
        escribirNotas(leerNotas().filter((nota) => ids.has(nota.id)));
        return releer();
      });
      alEntregar();
    };
    const cambio = () => { void releer(); };
    window.addEventListener(EVENTO_CAMBIO, cambio);
    window.addEventListener(EVENTO_ENTREGA, entregada);
    return () => {
      window.removeEventListener(EVENTO_CAMBIO, cambio);
      window.removeEventListener(EVENTO_ENTREGA, entregada);
    };
  }, [releer, alEntregar]);

  return pendientes;
}

/** El renglón del conteo físico con lo que falta por entregar encima. */
export function conPendientes(entry: SerializedEntry | null, tagId: string, nombre: string, pendientes: MarbetePendiente[]): SerializedEntry | null {
  let salida = entry;
  for (const { slot, piezas } of pendientes) {
    if (piezas === undefined) continue;
    const previa: SerializedEntry = salida ?? {
      tagId, count1: null, count1ByName: null, count1At: null, count2: null, count2ByName: null, count3: null, count3ByName: null
    };
    const llenos = ([1, 2, 3] as const).map((otro) => otro === slot || slotFilled(previa, otro)) as [boolean, boolean, boolean];
    const nueva = { ...previa, [`count${slot}`]: piezas, [`count${slot}ByName`]: nombre } as SerializedEntry;
    const [uno, dos, tres] = llenos;
    /*
     * Conteo ciego: si el otro número no se ve, no se puede saber si coinciden.
     * No se afirma ninguna diferencia hasta que conteste el servidor.
     */
    const seVen = nueva.count1 !== null && nueva.count2 !== null;
    salida = {
      ...nueva,
      slotsFilled: llenos,
      needsRecount: uno && dos && !tres && seVen && nueva.count1 !== nueva.count2,
      resolved: uno,
      hasMismatch: false
    };
  }
  return salida;
}

type Diario = { section: string; date: string; countId: string | null; status: string | null; previousDate: string | null; rows: DailyRow[]; summary: DailySummary };

/**
 * El estado guardado, puesto en el día de HOY.
 *
 * ⚠️ Sin esto, al abrir sin señal por la mañana se vería el conteo de ayer como
 * si fuera el de hoy: todo «ya contado» sin que nadie contara nada.
 */
export function diarioDeHoy<T extends Diario>(estado: T, hoy: string): T {
  if (estado.date >= hoy) return estado;
  const huboConteo = estado.countId !== null;
  const rows = estado.rows.map((row) => ({
    ...row, previous: huboConteo ? row.current : row.previous,
    current: null, count1: null, count2: null, count3: null, needsRecount: false, reason: null, reasonRef: null
  }));
  return { ...estado, date: hoy, countId: null, status: null, previousDate: huboConteo ? estado.date : estado.previousDate, rows, summary: summarize(rows) };
}

/** Las filas del conteo de dama con lo que falta por entregar encima. */
export function diarioConPendientes<T extends Diario>(estado: T, pendientes: MarbetePendiente[]): T {
  if (pendientes.length === 0) return estado;
  const rows = [...estado.rows];
  for (const { numero, slot, piezas, reason, reasonRef } of pendientes) {
    let indice = rows.findIndex((row) => row.number === numero);
    if (indice < 0) {
      // Marbete nuevo: su posición la asigna el servidor.
      rows.push({ number: numero, position: 0, label: null, previous: null, current: null, count1: null, count2: null, count3: null, needsRecount: false, reason: null, reasonRef: null });
      indice = rows.length - 1;
    }
    const fila = { ...rows[indice] };
    if (piezas !== undefined) fila[`count${slot}`] = piezas;
    if (reason !== undefined) fila.reason = reason;
    if (reasonRef !== undefined) fila.reasonRef = reasonRef;
    fila.current = entryReal({ count1: fila.count1, count2: fila.count2, count3: fila.count3 });
    fila.needsRecount = fila.count1 !== null && fila.count2 !== null && fila.count1 !== fila.count2 && fila.count3 === null;
    rows[indice] = fila;
  }
  return { ...estado, rows, summary: summarize(rows) };
}

/** Qué está haciendo quien captura ese conteo. Ver `lib/captura-diferida.ts`. */
export function intencionDe(slot: Slot, lleno: boolean, mio: boolean, pendientes: MarbetePendiente[]): Intencion {
  if (pendientes.some((nota) => nota.slot === slot && nota.piezas !== undefined)) return "propio";
  if (!lleno) return "nuevo";
  return mio ? "propio" : "ajeno";
}

/** Con la señal débil una petición puede quedarse colgada medio minuto. */
export const ESPERA_CAPTURA_MS = 8_000;
