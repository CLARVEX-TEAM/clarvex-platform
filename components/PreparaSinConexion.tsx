"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { fetchAppData } from "@/lib/app-data";
import { marcarAlDia, sesionGuardada, tocaPonerAlDia } from "@/lib/copias-locales";
import { COOKIE_INSTALADA } from "@/lib/portada";
import { esAplicacionInstalada } from "@/lib/puente-nativo";
import { consultasParaGuardar, pantallasParaGuardar } from "@/lib/rutas-sin-conexion";

/** Se espera a que la pantalla termine de cargar: guardar no puede frenar a quien la abrió. */
const ESPERA_MS = 6000;

/**
 * Deja la app lista para abrir sin internet. No pinta nada.
 *
 * Primero las pantallas (las guarda `public/sw.js`, la versión entera o nada) y
 * después las consultas, que pasan por el mismo SW y ahí se quedan.
 */
export function PreparaSinConexion() {
  const pathname = usePathname();
  const listo = useRef(false);
  const ocupado = useRef(false);

  useEffect(() => {
    const intentar = () => {
      if (ocupado.current) return;
      ocupado.current = true;
      void preparar(listo.current)
        .then((ok) => { listo.current ||= ok; })
        .catch(() => undefined)
        .finally(() => { ocupado.current = false; });
    };
    const reloj = window.setTimeout(intentar, ESPERA_MS);
    window.addEventListener("clarvex-online", intentar);
    return () => {
      window.clearTimeout(reloj);
      window.removeEventListener("clarvex-online", intentar);
    };
  }, [pathname]);

  return null;
}

async function preparar(pantallasListas: boolean): Promise<boolean> {
  const build = process.env.NEXT_PUBLIC_BUILD_ID;
  if (!build || build === "dev" || !("serviceWorker" in navigator) || !navigator.onLine) return false;
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false;
  // La demo es compartida y pública: ahí no se deja nada en el aparato.
  const sesion = sesionGuardada();
  if (!sesion || sesion.demo) return false;

  let ok = pantallasListas;
  if (!ok) {
    const enApp = esAplicacionInstalada() || document.cookie.includes(`${COOKIE_INSTALADA}=1`);
    const activo = (await navigator.serviceWorker.ready).active;
    if (!activo) return false;
    ok = await new Promise<boolean>((resolver) => {
      const canal = new MessageChannel();
      canal.port1.onmessage = (evento) => resolver((evento.data as { listo?: boolean }).listo === true);
      window.setTimeout(() => resolver(false), 120_000);
      activo.postMessage({ tipo: "preparar", build, ...pantallasParaGuardar(sesion, enApp) }, [canal.port2]);
    });
  }

  if (!sesion.checklistOnly && sesion.role !== "REGIONAL" && navigator.serviceWorker.controller && tocaPonerAlDia(sesion.id)) {
    marcarAlDia(sesion.id);
    for (const ruta of consultasParaGuardar({ id: sesion.id, kpis: sesion.kpisEnabled !== false }, new Date())) {
      // Una por una: esto corre detrás de lo que la persona está haciendo.
      await fetch(ruta, { cache: "no-store" }).catch(() => undefined);
    }
    for (const scope of ["announcements", "pendings"] as const) await fetchAppData({ scope }).catch(() => undefined);
  }
  return ok;
}
