"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { MarcaClarvex } from "@/components/MarcaClarvex";

/** La puerta al Wrapped. No se pinta mientras esté cerrado o no haya nada que contar. */
export function EntradaWrapped({ className = "mt-4" }: { className?: string }) {
  const [anio, setAnio] = useState<number | null>(null);
  useEffect(() => {
    let vigente = true;
    fetch("/api/wrapped", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { wrapped: { anio: number } | null } | null) => { if (vigente && d?.wrapped) setAnio(d.wrapped.anio); })
      .catch(() => undefined);
    return () => { vigente = false; };
  }, []);
  if (anio === null) return null;
  return (
    <Link href="/wrapped" className={`tappable flex min-h-24 items-center gap-4 rounded-2xl bg-[#1b1035] p-5 text-white ${className}`}>
      <span className="min-w-0 flex-1">
        <MarcaClarvex alto={18} />
        <span className="mt-3 block text-lead font-semibold tracking-tight">Tu {anio} en la tienda</span>
        <span className="block text-ui text-[#c9b6ff]">Ventas, mejor mes y asistencia</span>
      </span>
      <ChevronRight size={22} className="shrink-0" />
    </Link>
  );
}
