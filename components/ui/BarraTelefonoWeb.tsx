"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { BarChart3, Boxes, CalendarDays, Home, LayoutGrid } from "lucide-react";
import { getSession } from "@/lib/auth";
import { haptic } from "@/lib/haptics";
import { esAplicacionInstalada } from "@/lib/puente-nativo";
import { portadaDe } from "@/lib/portada";


/** Navegación de la PWA. Todas las herramientas están en Más, según el puesto. */
export const NAV_WEB: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/manager", label: "Inicio", icon: Home },
  { href: "/kpis", label: "Ventas", icon: BarChart3 },
  { href: "/conteos", label: "Conteos", icon: Boxes },
  { href: "/horarios", label: "Horarios", icon: CalendarDays },
  { href: "/todo", label: "Más", icon: LayoutGrid }
];

export function BarraTelefonoWeb() {
  const [homeHref, setHomeHref] = useState("/manager");
  const [kpisEnabled, setKpisEnabled] = useState(false);
  const [kiosk, setKiosk] = useState<boolean | null>(null);
  const pathname = usePathname() ?? "";

  useEffect(() => {
    getSession()
      .then((session) => {
        setHomeHref(session ? portadaDe(session, esAplicacionInstalada()) : "/manager");
        setKpisEnabled(session?.kpisEnabled !== false);
        setKiosk(session?.checklistOnly === true);
      })
      .catch(() => setKiosk(false));
  }, []);

  if (kiosk !== false) return null;

  const items = kpisEnabled ? NAV_WEB : NAV_WEB.filter((item) => item.href !== "/kpis");
  const activeHref = pathname === "/manager" || pathname === "/advisor" || pathname === "/mi-dia"
    ? "/manager"
    : items.find((item) => item.href !== "/todo" && pathname.startsWith(item.href))?.href ?? "/todo";

  return (
    <nav aria-label="Navegación principal" data-barra-abajo="" className="pwa-nav">
      <div className="pwa-nav-items">
        {items.map((item) => {
          const active = item.href === activeHref;
          return (
            <Link
              key={item.href}
              data-inicio={item.icon === Home || undefined}
              href={item.href === "/manager" ? homeHref : item.href}
              aria-current={active ? "page" : undefined}
              aria-label={item.label}
              onClick={() => { if (!active) haptic("light"); }}
              className="pwa-nav-item"
            >
              <span className="pwa-nav-icon"><item.icon size={20} strokeWidth={active ? 2.2 : 1.7} /></span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
