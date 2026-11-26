"use client";

import { useEffect, useState } from "react";
import LoginNativo from "./LoginNativo";
import LoginPwa from "./LoginPwa";
import { enContenedorNativo } from "@/lib/puente-nativo";

/** El acceso de Android conserva su diseño anterior; la PWA usa el rediseño. */
export default function LoginPage() {
  const [nativa, setNativa] = useState<boolean | null>(null);

  useEffect(() => { setNativa(enContenedorNativo()); }, []);

  if (nativa === null) return null;
  return nativa ? <LoginNativo /> : <LoginPwa />;
}
