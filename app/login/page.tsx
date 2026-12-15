"use client";

import { useEffect, useState } from "react";
import LoginNativo from "./LoginNativo";
import LoginPwa from "./LoginPwa";
import { enContenedorNativo } from "@/lib/puente-nativo";

/** Android y PWA comparten la entrada y conservan sus propios teclados y flujos. */
export default function LoginPage() {
  const [nativa, setNativa] = useState<boolean | null>(null);

  useEffect(() => { setNativa(enContenedorNativo()); }, []);

  if (nativa === null) return null;
  return nativa ? <LoginNativo /> : <LoginPwa />;
}
