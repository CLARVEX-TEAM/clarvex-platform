"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui";

export function EmailStep({
  name,
  onSave,
  onSkip
}: {
  name: string;
  onSave: (email: string) => Promise<void>;
  onSkip: () => void;
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = email.trim();
    if (!value.includes("@") || !value.includes(".")) {
      setError("Escribe un correo válido.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave(value);
    } catch (saveError) {
      setError(saveError instanceof Error && saveError.message ? saveError.message : "No se pudo guardar el correo.");
      setBusy(false);
    }
  }

  return (
    <motion.div
      key="email"
      initial={{ opacity: 0, x: 32 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -32 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className="grid size-11 place-items-center rounded-[14px] bg-volt/10 text-volt"><Mail size={20} /></span>
      <h2 className="mt-4 text-2xl font-semibold tracking-[-0.035em] text-ink">Tu correo</h2>
      <p className="mt-2 text-sm leading-6 text-muted">
        {name ? `${name}, ` : ""}déjanos tu correo. Es la única forma de recuperar tu acceso si algún día olvidas tu PIN. Sin él, tu gerente tendrá que restablecerlo.
      </p>

      <form onSubmit={submit} className="mt-6">
        <label htmlFor="login-email" className="block text-xs font-semibold text-ink">Correo electrónico</label>
        <input
          id="login-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoFocus
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="tucorreo@ejemplo.com"
          className="mt-2 min-h-13 w-full rounded-[14px] border border-line bg-panel px-4 text-base text-ink outline-none transition placeholder:text-muted focus:border-volt focus:ring-4 focus:ring-volt/10"
        />
        {error ? <p role="alert" className="mt-3 text-sm font-semibold text-red-600 dark:text-red-400">{error}</p> : null}
        <Button type="submit" variant="primary" loading={busy} className="mt-5 min-h-13 w-full rounded-[14px]">
          Guardar y entrar
        </Button>
        <button type="button" onClick={onSkip} disabled={busy} className="mt-2 min-h-11 w-full text-sm font-medium text-muted transition hover:text-ink disabled:opacity-55">
          Ahora no
        </button>
      </form>
    </motion.div>
  );
}
