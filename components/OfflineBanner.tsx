"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, CloudUpload, TriangleAlert, WifiOff } from "lucide-react";
import { EVENTO_CAMBIO, EVENTO_ENTREGA, drenar, resolverFallida, resumen } from "@/lib/cola-envio";
import { siguienteConexion, type SenalDeConexion } from "@/lib/conexion";

/**
 * La franja de estado de arriba. Avisa "Sin conexión", "Conexión restablecida"
 * y --desde la cola sin conexión-- lo que queda por mandar o se perdió.
 *
 * ⚠️ **Es UNA sola franja a propósito.** Dos avisos fijos arriba se tapan entre
 * sí, y el que queda debajo no lo ve nadie.
 *
 * ⚠️ **Las fallidas se enseñan aunque haya conexión y no se quitan solas.** Una
 * captura que no llegó y no se dice deja a la persona creyendo que quedó
 * guardada, que es el fallo que esta app lleva meses persiguiendo en otras
 * formas. Se van cuando la persona dice que ya las rehizo.
 *
 * ⚠️ **Y «sin conexión» se despinta con TRES señales, no solo con el evento
 * `online`.** En Android ese evento puede no llegar nunca: reportado en tienda
 * el 18 de septiembre de 2026, con las capturas ya entregadas y la franja roja
 * todavía puesta. La decisión vive en `lib/conexion`, con pruebas.
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  const [justReconnected, setJustReconnected] = useState(false);
  const [cola, setCola] = useState<Awaited<ReturnType<typeof resumen>>>({ pendientes: 0, fallidas: 0, aviso: "", errores: [] });
  /** De cuándo es la copia más vieja que se está viendo. La manda `public/sw.js`. */
  const [copia, setCopia] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  async function resolver(id: string, etiqueta: string, accion: "descartar" | "reintentar") {
    if (ocupado || (accion === "descartar" && !window.confirm(`¿Descartar solo «${etiqueta}»? Se quitará del dispositivo sin enviarla.`))) return;
    setOcupado(true);
    setError("");
    try {
      if (!await resolverFallida(id, accion)) setError("No se pudo actualizar el envío. Inténtalo de nuevo.");
    } catch {
      setError("No se pudo actualizar el envío. Inténtalo de nuevo.");
    } finally {
      setOcupado(false);
    }
  }

  const releerCola = useCallback(() => {
    void resumen().then(setCola);
  }, []);

  /*
   * Todas las señales pasan por aquí para que la regla esté en un solo sitio y
   * se pueda probar. `clarvex-online` se emite al recuperar, que es lo que hace
   * que las demás pantallas vuelvan a pedir sus datos.
   */
  const senal = useCallback((entrada: SenalDeConexion) => {
    setOffline((sinConexion) => {
      const estado = siguienteConexion(sinConexion, entrada);
      if (estado.recupero) {
        setJustReconnected(true);
        window.dispatchEvent(new Event("clarvex-online"));
        window.setTimeout(() => setJustReconnected(false), 2500);
      }
      return estado.sinConexion;
    });
  }, []);

  useEffect(() => {
    const mirar = () => {
      if (typeof navigator !== "undefined") senal({ tipo: "mirada", enLinea: navigator.onLine });
    };
    mirar();

    const cayo = () => senal({ tipo: "evento-offline" });
    const volvio = () => senal({ tipo: "evento-online" });
    /*
     * ⚠️ Una entrega es la prueba MÁS fuerte de que hay conexión: el servidor
     * acaba de contestar. Es la que rescata el caso de Android, donde el evento
     * `online` puede no llegar jamás.
     */
    const entrego = () => senal({ tipo: "entrega" });

    window.addEventListener("offline", cayo);
    window.addEventListener("online", volvio);
    window.addEventListener(EVENTO_ENTREGA, entrego);
    // Volver a la app SÍ llega siempre en Android; ahí se vuelve a mirar.
    document.addEventListener("visibilitychange", mirar);
    return () => {
      window.removeEventListener("offline", cayo);
      window.removeEventListener("online", volvio);
      window.removeEventListener(EVENTO_ENTREGA, entrego);
      document.removeEventListener("visibilitychange", mirar);
    };
  }, [senal]);

  /*
   * Con una señal sin internet el teléfono nunca se dio por desconectado, así
   * que tampoco avisa cuando vuelve: la franja se quedaba puesta y la cola sin
   * salir hasta la siguiente consulta. Mientras esté puesta, cada toque pregunta
   * (como mucho cada 5 s). Sin temporizador: si nadie la usa, no gasta nada.
   */
  useEffect(() => {
    if (!offline) return;
    let ultima = 0;
    const preguntar = () => {
      if (Date.now() - ultima < 5_000) return;
      ultima = Date.now();
      fetch("/api/version", { cache: "no-store", signal: AbortSignal.timeout(4_000) })
        .then((respuesta) => { if (respuesta.ok) senal({ tipo: "entrega" }); })
        .catch(() => undefined);
    };
    window.addEventListener("pointerdown", preguntar);
    return () => window.removeEventListener("pointerdown", preguntar);
  }, [offline, senal]);

  /*
   * ⚠️ **La cola se vacía por EVENTO, nunca por temporizador.** Insistir cada X
   * segundos gastaría batería sin ninguna señal de que algo haya cambiado.
   *
   * ⚠️ **Y `visibilitychange` no sobra.** En Android el `online` del WebView no
   * siempre llega: volver a la app es la señal que sí existe siempre, y es justo
   * cuando la persona vuelve a estar bajo el wifi de la tienda.
   */
  useEffect(() => {
    releerCola();
    void drenar();

    const vaciar = () => { void drenar(); };
    const alVolver = () => {
      if (document.visibilityState === "visible") vaciar();
    };
    window.addEventListener("clarvex-online", vaciar);
    window.addEventListener(EVENTO_CAMBIO, releerCola);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      window.removeEventListener("clarvex-online", vaciar);
      window.removeEventListener(EVENTO_CAMBIO, releerCola);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [releerCola]);

  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    let reloj = 0;
    let ultimaVuelta = 0;
    const alLlegar = (evento: MessageEvent) => {
      const { tipo, guardado, sinRed } = (evento.data ?? {}) as { tipo?: string; guardado?: number; sinRed?: boolean };
      /*
       * Con el wifi de la plaza el teléfono jura que hay red y no hay internet:
       * manda lo que le pasó a la petición. El freno evita que una red a medias
       * haga repetir las consultas sin parar.
       */
      if (tipo === "red" && Date.now() - ultimaVuelta > 15_000) {
        ultimaVuelta = Date.now();
        senal({ tipo: "entrega" });
      }
      if (tipo !== "copia" || !guardado) return;
      if (sinRed) senal({ tipo: "evento-offline" });
      setCopia((actual) => Math.min(actual ?? guardado, guardado));
      window.clearTimeout(reloj);
      reloj = window.setTimeout(() => setCopia(null), 12_000);
    };
    const olvidar = () => setCopia(null);
    sw.addEventListener("message", alLlegar);
    window.addEventListener("clarvex-online", olvidar);
    return () => {
      window.clearTimeout(reloj);
      sw.removeEventListener("message", alLlegar);
      window.removeEventListener("clarvex-online", olvidar);
    };
  }, [senal]);

  // La franja que se queda puesta empuja la pantalla; la que dura un momento, no.
  const fija = offline || cola.fallidas > 0 || copia !== null;
  useEffect(() => {
    document.documentElement.toggleAttribute("data-franja", fija);
  }, [fija]);

  const franja =
    "fixed inset-x-0 top-0 z-90 flex items-center justify-center gap-2 px-4 text-center text-[13px] font-bold text-white shadow-md";
  const movimiento = {
    initial: { y: -48, opacity: 0 },
    animate: { y: 0, opacity: 1 },
    exit: { y: -48, opacity: 0 },
    transition: { type: "spring" as const, stiffness: 420, damping: 32 }
  };
  const alto = { paddingTop: "calc(var(--barra-sistema, 0px) + 0.45rem)", paddingBottom: "0.45rem" };

  const pendientes = cola.pendientes > 0
    ? ` · ${cola.pendientes} guardada${cola.pendientes === 1 ? "" : "s"} para enviar`
    : "";

  return (
    <AnimatePresence>
      {offline ? (
        <motion.div key="offline" {...movimiento} data-transient className={`${franja} bg-slate-700`} style={alto}>
          <WifiOff size={15} /> Sin conexión · {cola.pendientes > 0 ? `${cola.pendientes} por enviar` : copia ? `datos ${cuando(copia)}` : "ves lo último guardado"}
        </motion.div>
      ) : cola.fallidas > 0 ? (
        <motion.div key="fallidas" {...movimiento} data-transient className={`${franja} bg-ember`} style={alto}>
          <TriangleAlert size={15} />
          <details className="max-h-[65dvh] w-full max-w-xl overflow-y-auto">
            <summary className="cursor-pointer py-1">Mis envíos · {cola.fallidas} con error{pendientes}</summary>
            {error && <p role="alert">{error}</p>}
            <ul className="divide-y divide-white/40 text-left">
              {cola.errores.map(item => (
                <li key={item.id} className="py-3">
                  <p className="break-words">{item.etiqueta} · {new Date(item.creada).toLocaleString("es-MX")}</p>
                  <p className="font-normal">{item.ultimoError || "Sin confirmación"}</p>
                  <div className="mt-1 flex flex-wrap gap-4 underline">
                    <button type="button" className="py-2" disabled={ocupado} onClick={() => void resolver(item.id, item.etiqueta, "reintentar")}>Reintentar</button>
                    <a href={item.corregir} className="py-2">Corregir</a>
                    <button type="button" className="py-2" disabled={ocupado} onClick={() => void resolver(item.id, item.etiqueta, "descartar")}>Descartar</button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        </motion.div>
      ) : cola.pendientes > 0 ? (
        <motion.div key="cola" {...movimiento} data-transient className={`${franja} bg-sky-600`} style={alto}>
          <CloudUpload size={15} /> Enviando {cola.pendientes} captura{cola.pendientes === 1 ? "" : "s"}…
        </motion.div>
      ) : copia ? (
        <motion.div key="copia" {...movimiento} data-transient className={`${franja} bg-sky-600`} style={alto}>
          <WifiOff size={15} /> Señal débil · datos {cuando(copia)}
        </motion.div>
      ) : justReconnected ? (
        <motion.div key="online" {...movimiento} data-transient className={`${franja} bg-mint`} style={alto}>
          <CheckCircle2 size={15} /> Conexión restablecida
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** «de las 10:42 a. m.», o con el día si no es de hoy. */
function cuando(guardado: number): string {
  const fecha = new Date(guardado);
  const hora = fecha.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", hour12: true });
  return fecha.toDateString() === new Date().toDateString()
    ? `de las ${hora}`
    : `del ${fecha.toLocaleDateString("es-MX", { weekday: "short", day: "numeric" })}, ${hora}`;
}
