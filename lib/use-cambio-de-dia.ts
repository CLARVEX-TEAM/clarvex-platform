"use client";

import { useEffect, useRef } from "react";
import { dashboardDateKey } from "@/lib/dashboard-kpi";

/**
 * Milisegundos que faltan para que cambie el día en la zona de la tienda.
 *
 * Se calcula con la hora de la TIENDA, no con la del teléfono ni con UTC: en
 * UTC el día cambia a las 18:00 de Monterrey, que es a media jornada.
 * Se suma un segundo de margen para despertar ya del otro lado.
 */
export function msHastaSiguienteDia(ahora = new Date(), timeZone = "America/Mexico_City") {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    }).formatToParts(ahora).map((p) => [p.type, p.value])
  );
  const transcurrido =
    (Number(partes.hour) * 3600 + Number(partes.minute) * 60 + Number(partes.second)) * 1000 + ahora.getMilliseconds();
  return 24 * 3600 * 1000 - transcurrido + 1000;
}

/**
 * Avisa cuando la pantalla sigue abierta y ya cambió el día.
 *
 * ⚠️ **Por qué existe.** Una pantalla del teléfono no se vuelve a montar al día
 * siguiente: Android deja la app viva en segundo plano, y al volver a abrirla
 * se ve lo mismo que la noche anterior. En el checklist eso no era solo una
 * vista vieja: la fecha cargada **viaja con cada captura**, así que marcar una
 * tarea a la mañana siguiente la marcaba en el día de AYER.
 *
 * Se mira en dos momentos:
 * - **al volver a la app** (`visibilitychange`, `focus`, `pageshow`): es el caso
 *   real, abrir el teléfono por la mañana. Los temporizadores de una app en
 *   segundo plano se congelan, así que solo con el de abajo no bastaría.
 * - **un único temporizador a medianoche**, para la pantalla que se quedó
 *   encendida toda la noche --el teléfono de la tienda--. Es uno por día, no un
 *   sondeo: no gasta batería mirando algo que no ha cambiado.
 *
 * @param dia     el día que tiene cargado la pantalla (`AAAA-MM-DD`), o vacío
 *                mientras no haya cargado nada.
 * @param alCambiar se llama con el día nuevo.
 */
export function useCambioDeDia(dia: string | null | undefined, alCambiar: (nuevo: string) => void) {
  const aviso = useRef(alCambiar);
  aviso.current = alCambiar;

  useEffect(() => {
    if (!dia) return;
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const revisar = () => {
      const hoy = dashboardDateKey();
      if (hoy !== dia) aviso.current(hoy);
    };
    const alVolver = () => { if (document.visibilityState === "visible") revisar(); };
    const programar = () => {
      temporizador = setTimeout(() => { revisar(); programar(); }, msHastaSiguienteDia());
    };

    revisar();
    programar();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", revisar);
    window.addEventListener("pageshow", revisar);
    return () => {
      if (temporizador) clearTimeout(temporizador);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", revisar);
      window.removeEventListener("pageshow", revisar);
    };
  }, [dia]);
}
