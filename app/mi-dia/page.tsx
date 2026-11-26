"use client";

import { useEffect, useState } from "react";
import MiDiaNativo from "@/components/my-day/MiDiaNativo";
import MiDiaPwa from "@/components/my-day/pwa/MiDiaPwa";
import { enContenedorNativo } from "@/lib/puente-nativo";

/** La APK conserva su interfaz; el rediseño pertenece a la PWA. */
export default function MyDayPage() {
  const [nativa, setNativa] = useState<boolean | null>(null);

  useEffect(() => { setNativa(enContenedorNativo()); }, []);

  if (nativa === null) return null;
  return nativa ? <MiDiaNativo /> : <MiDiaPwa />;
}
