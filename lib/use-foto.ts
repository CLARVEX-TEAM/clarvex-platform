"use client";

import { useState } from "react";
import { photoSrc } from "@/lib/photo-src";

/**
 * La foto de perfil y qué hacer si no carga. Sin señal, una foto que nunca se
 * bajó dejaba el dibujo de «imagen rota»: ahora salen las iniciales.
 */
export function useFoto(photoUrl: string | null | undefined): { src: string | null; alFallar: () => void } {
  const src = photoSrc(photoUrl);
  const [rota, setRota] = useState<string | null>(null);
  return { src: src === rota ? null : src, alFallar: () => setRota(src) };
}
