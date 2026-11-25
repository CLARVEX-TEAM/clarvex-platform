"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { getSession } from "@/lib/auth";
import { accesosPara } from "@/lib/accesos-telefono";
import { useSuperficiePwa } from "@/lib/superficie-pwa";

/*
 * ⚠️ Las listas ya NO viven aquí: se movieron a `lib/accesos-telefono.ts`.
 *
 * Este componente solo se pinta en `/advisor` y `/manager`, así que cuando
 * «Mi día» sustituyó a esas portadas dentro de la APK se llevó consigo la única
 * entrada a nueve pantallas. Con la lista en un módulo aparte, «Mi día» ofrece
 * exactamente los mismos accesos y con el mismo reparto por puesto, y
 * `tests/accesos-telefono.test.ts` comprueba que ninguna quede huérfana.
 */

interface QuickActionsProps {
  variant?: "manager" | "advisor";
  delay?: number;
  knownKpisEnabled?: boolean;
}

export function QuickActions({ variant = "manager", delay = 0.30, knownKpisEnabled }: QuickActionsProps) {
  // Se asume encendido hasta saber lo contrario: si la consulta falla, es mejor
  // un acceso de más que ver la rejilla reacomodarse al cargar.
  const [kpisEnabled, setKpisEnabled] = useState(true);
  const pwa = useSuperficiePwa();
  useEffect(() => {
    if (knownKpisEnabled !== undefined) return;
    getSession().then((session) => setKpisEnabled(session?.kpisEnabled !== false)).catch(() => undefined);
  }, [knownKpisEnabled]);

  // `accesosPara` decide por PUESTO; aquí la variante ya viene resuelta por la
  // portada, así que se le pasa un puesto representativo de cada lado.
  const actions = accesosPara(variant === "manager" ? "GERENTE" : "ASESOR", knownKpisEnabled ?? kpisEnabled);

  if (pwa) {
    const destacados = ["/horarios", "/pendientes", "/conteos", "/capacitacion"];
    return (
      <section className="home-shortcuts">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-ink">A mano</h2>
          <Link href="/todo" className="inline-flex min-h-11 items-center text-sm font-medium text-volt">Ver todo</Link>
        </div>
        <div className="home-actions grid grid-cols-2 gap-3">
          {actions.filter((action) => destacados.includes(action.href)).map((action) => (
            <Link key={action.href} href={action.href} className="flex items-center gap-2.5 border border-line bg-card px-3.5 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl"><action.icon size={19} /></span>
              <span className="text-sm font-medium text-ink">{action.href === "/pendientes" ? "Pendientes" : action.label}</span>
            </Link>
          ))}
        </div>
      </section>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1], delay }}
      className="home-actions grid grid-cols-2 gap-2.5"
    >
      {actions.map((action) => (
        <motion.div key={action.href} whileTap={{ scale: 0.985 }}>
          <Link
            href={action.href}
            className="card-3d flex min-h-[52px] items-center gap-2.5 rounded-2xl border border-line bg-card px-3.5 py-3 transition hover:border-muted/50"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-xl border border-line bg-void text-ink/65">
              <action.icon size={16} />
            </span>
            <span className="text-[12.5px] font-medium leading-snug tracking-[-0.01em] text-ink/85">
              {action.label}
            </span>
          </Link>
        </motion.div>
      ))}
    </motion.div>
  );
}
