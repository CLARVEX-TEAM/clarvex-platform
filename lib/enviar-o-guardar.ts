"use client";

import { useEffect, useState } from "react";
import { leerTodo } from "@/lib/cola-almacen";
import { claveNueva, drenar, encolar, EVENTO_CAMBIO, EVENTO_ENTREGA } from "@/lib/cola-envio";

/** Lo que se le dice a la persona cuando quedó en el teléfono. */
export const SE_ENVIA_SOLO = "Guardado en tu teléfono. Se envía solo cuando vuelva la señal.";
const NO_CABE = "No se guardó: no hay señal y el teléfono no tiene espacio.";
const ESPERA_MS = 8_000;
/** Una foto tarda más en subir con la señal de la plaza. */
const ESPERA_CON_FOTO_MS = 30_000;

export type Envio<T> =
  | { estado: "enviado"; data: T }
  | { estado: "guardado" }
  | { estado: "rechazado"; error: string };

type Captura = {
  ruta: string;
  /** Cómo se llama en «Mis envíos». Si el servidor la rechaza, es lo que queda a la vista. */
  etiqueta: string;
  /** Quien lo hace: el servidor no lo acepta a nombre de otra persona. */
  userId: string;
  datos?: unknown;
  /** Para rutas que ya reciben formulario (fotos). */
  campos?: Array<[string, string | Blob]>;
};

/**
 * Lo manda y, si no hay señal, lo deja en la cola.
 *
 * ⚠️ **La clave es la MISMA en los dos caminos.** Si la petición llegó pero la
 * respuesta se perdió, lo encolado se reconoce y no se repite.
 */
export async function enviarOGuardar<T>({ ruta, etiqueta, userId, datos, campos = [] }: Captura): Promise<Envio<T>> {
  const id = claveNueva();
  const todos: Array<[string, string | Blob]> = [
    ["de", userId], ...(datos === undefined ? [] : [["datos", JSON.stringify(datos)] as [string, string]]), ...campos
  ];
  const conFoto = campos.some(([, valor]) => typeof valor !== "string");
  if (navigator.onLine) {
    try {
      const form = new FormData();
      for (const [nombre, valor] of todos) {
        if (typeof valor === "string") form.append(nombre, valor);
        else form.append(nombre, valor, valor instanceof File ? valor.name : "archivo");
      }
      const respuesta = await fetch(ruta, {
        method: "POST", body: form, headers: { "Idempotency-Key": id },
        signal: AbortSignal.timeout(conFoto ? ESPERA_CON_FOTO_MS : ESPERA_MS)
      });
      if (respuesta.status < 500) {
        const data = await respuesta.json().catch(() => ({})) as T & { error?: string };
        if (respuesta.ok) return { estado: "enviado", data };
        return { estado: "rechazado", error: data.error ?? `No se pudo guardar (${respuesta.status}).` };
      }
    } catch { /* no salió o nadie contestó: a la cola */ }
  }
  const foto = campos.find(([, valor]) => valor instanceof File)?.[1];
  const guardado = await encolar({ id, ruta, etiqueta, campos: todos, nombreArchivo: foto instanceof File ? foto.name : null });
  if (!guardado) return { estado: "rechazado", error: NO_CABE };
  // `onLine` miente en los dos sentidos: si sí había red, sale ahora mismo.
  void drenar();
  return { estado: "guardado" };
}

/**
 * Las rutas que esperan señal y casan con `patron`: así la pantalla sigue
 * enseñando «Enterado» o «Cerrado» después de cerrar y abrir la app.
 *
 * ⚠️ Solo se mira la RUTA: en la APK la cola no devuelve el contenido al listar.
 */
export function usePorEnviar(patron: RegExp, alEntregar?: () => void): string[] {
  const [rutas, setRutas] = useState<string[]>([]);
  const fuente = patron.source;
  useEffect(() => {
    const casa = new RegExp(fuente);
    const releer = () => void leerTodo().then((cola) =>
      setRutas((antes) => {
        const nuevas = cola.filter((op) => op.estado === "pendiente" && casa.test(op.ruta)).sort((a, b) => a.creada - b.creada).map((op) => op.ruta);
        return nuevas.join() === antes.join() ? antes : nuevas;
      }));
    const entregada = () => { releer(); alEntregar?.(); };
    releer();
    window.addEventListener(EVENTO_CAMBIO, releer);
    window.addEventListener(EVENTO_ENTREGA, entregada);
    return () => {
      window.removeEventListener(EVENTO_CAMBIO, releer);
      window.removeEventListener(EVENTO_ENTREGA, entregada);
    };
  }, [fuente, alEntregar]);
  return rutas;
}
