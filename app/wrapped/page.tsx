"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Historias } from "@/components/wrapped/Historias";
import { useSession } from "@/lib/use-session";
import { portadaDe } from "@/lib/portada";
import { esAplicacionInstalada } from "@/lib/puente-nativo";
import type { Wrapped } from "@/lib/wrapped-textos";

type Estado = { tipo: "cargando" } | { tipo: "error" } | { tipo: "sin-datos"; abierto: boolean } | { tipo: "listo"; wrapped: Wrapped };

export default function WrappedPage() {
  const router = useRouter();
  const { session, failed, reload } = useSession({ redirectOnMissing: true });
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });

  const cargar = useCallback(async () => {
    setEstado({ tipo: "cargando" });
    try {
      const r = await fetch("/api/wrapped", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const datos = await r.json() as { abierto: boolean; wrapped: Wrapped | null };
      setEstado(datos.wrapped ? { tipo: "listo", wrapped: datos.wrapped } : { tipo: "sin-datos", abierto: datos.abierto });
    } catch {
      setEstado({ tipo: "error" });
    }
  }, []);

  useEffect(() => { if (session) void cargar(); }, [session, cargar]);

  const salir = useCallback(() => {
    router.replace(session ? portadaDe(session, esAplicacionInstalada()) : "/");
  }, [router, session]);

  if (estado.tipo === "listo") return <Historias wrapped={estado.wrapped} onCerrar={salir} />;

  const fallo = failed || estado.tipo === "error";
  return (
    <main className="flex min-h-dvh flex-col items-start justify-center gap-4 bg-[#1b1035] p-6 text-white">
      {fallo ? <>
        <h1 className="text-h2 font-semibold">No se pudo abrir tu año</h1>
        <p className="text-[#c9b6ff]">Revisa tu conexión y vuelve a intentarlo.</p>
        <button type="button" onClick={() => { void (session ? cargar() : reload()); }} className="min-h-12 rounded-2xl bg-white px-6 font-semibold text-[#1b1035]">Reintentar</button>
      </> : estado.tipo === "sin-datos" ? <>
        <h1 className="text-h2 font-semibold">{estado.abierto ? "Todavía no hay ventas tuyas este año" : "Tu resumen del año aún no está listo"}</h1>
        <p className="text-[#c9b6ff]">{estado.abierto ? "Tu resumen se arma con las ventas capturadas a tu nombre." : "Te avisaremos cuando puedas verlo."}</p>
        <button type="button" onClick={salir} className="min-h-12 rounded-2xl bg-white px-6 font-semibold text-[#1b1035]">Volver al inicio</button>
      </> : <p role="status">Preparando tu año…</p>}
    </main>
  );
}
