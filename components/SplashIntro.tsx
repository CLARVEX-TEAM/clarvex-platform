"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { esVerificacionPublica } from "@/lib/portada";
import { BrandIntro } from "./BrandIntro";

export function SplashIntro() {
  const pathname = usePathname();
  const [entry] = useState(pathname);

  useEffect(() => {
    // También se libera la pantalla nativa al abrir una credencial pública.
    void import("@capacitor/splash-screen")
      .then(({ SplashScreen }) => SplashScreen.hide({ fadeOutDuration: 150 }))
      .catch(() => undefined);
  }, []);

  // En /login la animación vive en la cabecera y deja el formulario disponible.
  // Si se abrió /, la misma intro acompaña la resolución de la sesión.
  if (entry === "/login" || esVerificacionPublica(entry) || esVerificacionPublica(pathname)) return null;
  return <BrandIntro splash />;
}
