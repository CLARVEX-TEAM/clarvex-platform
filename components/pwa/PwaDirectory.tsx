"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BarChart3, Bell, CheckSquare, ChevronRight, ClipboardCheck, HelpCircle, Megaphone, Search, UserRound, X } from "lucide-react";
import { accesosPara, esGerencia, type AccesoTelefono } from "@/lib/accesos-telefono";
import type { User } from "@/lib/types";
import styles from "./PwaDirectory.module.css";

const grupos = [
  { titulo: "Tu jornada", rutas: ["/horarios", "/plan", "/pendientes", "/checklist", "/asistencia", "/uniformes", "/solicitudes"] },
  { titulo: "Tienda y resultados", rutas: ["/kpis", "/conteos", "/faltantes", "/equipo", "/campanas/tailored-help"] },
  { titulo: "Conecta y aprende", rutas: ["/comunicados", "/chat", "/bitacora", "/capacitacion", "/kudos", "/encuestas"] },
  { titulo: "Tu cuenta", rutas: ["/perfil", "/credencial", "/notificaciones", "/soporte", "/suscripcion"] }
];

const accesosComunes: AccesoTelefono[] = [
  { href: "/plan", label: "Plan del día", icon: CheckSquare },
  { href: "/perfil", label: "Mi perfil", icon: UserRound },
  { href: "/notificaciones", label: "Notificaciones", icon: Bell },
  { href: "/comunicados", label: "Comunicados", icon: Megaphone },
  { href: "/soporte", label: "Soporte", icon: HelpCircle }
];

const etiquetas: Record<string, string> = {
  "/plan": "Plan del día",
  "/pendientes": "Pendientes",
  "/kpis": "Ventas y metas"
};

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function PwaDirectory({ session }: { session: User }) {
  const [busqueda, setBusqueda] = useState("");
  const buscarId = useId();
  const accesos = new Map([...accesosPara(session.role, session.kpisEnabled !== false), ...accesosComunes].map((a) => [a.href, a]));
  if (session.kpisEnabled !== false) accesos.set("/kpis", { href: "/kpis", label: "Ventas y metas", icon: BarChart3 });
  if (esGerencia(session.role)) accesos.set("/checklist", { href: "/checklist", label: "Checklist", icon: ClipboardCheck });
  const gruposVisibles = grupos.map((grupo) => ({
    ...grupo,
    accesos: grupo.rutas.flatMap((ruta) => {
      const acceso = accesos.get(ruta);
      if (!acceso) return [];
      const label = etiquetas[ruta] ?? acceso.label;
      return normalizar(label).includes(normalizar(busqueda.trim())) ? [{ ...acceso, label }] : [];
    })
  })).filter((grupo) => grupo.accesos.length > 0);

  return (
    <div className={styles.directory}>
      <div className={styles.search}>
        <Search size={19} aria-hidden="true" />
        <label htmlFor={buscarId} className="sr-only">Buscar una herramienta</label>
        <input id={buscarId} type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="¿Qué necesitas hacer?" />
        {busqueda && <button type="button" onClick={() => setBusqueda("")} aria-label="Limpiar búsqueda"><X size={18} /></button>}
      </div>

      {!busqueda && (
        <Link href="/horarios" className={styles.featured}>
          <span><strong>Organiza tu semana</strong><span>Consulta tus horarios y próximos turnos</span></span>
          <ArrowUpRight size={23} aria-hidden="true" />
        </Link>
      )}

      {gruposVisibles.map((grupo) => (
        <section key={grupo.titulo} aria-label={grupo.titulo} className={styles.group}>
          <h2>{grupo.titulo}</h2>
          <div className={styles.links}>
            {grupo.accesos.map((acceso) => (
              <Link key={acceso.href} href={acceso.href}>
                <span className={styles.icon}><acceso.icon size={20} strokeWidth={1.7} /></span>
                <span>{acceso.label}</span>
                <ChevronRight size={17} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      ))}

      {gruposVisibles.length === 0 && <p role="status" className={styles.empty}>No encontramos esa herramienta. Prueba con otro nombre.</p>}
    </div>
  );
}
