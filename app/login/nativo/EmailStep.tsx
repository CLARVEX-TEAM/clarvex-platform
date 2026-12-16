"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Mail } from "lucide-react";
import styles from "../login.module.css";

/**
 * Captura del correo, justo después de entrar con el PIN.
 *
 * ¿Por qué aquí y no en la pantalla de recuperación? Porque aquí HAY SESIÓN.
 * Pedirlo en `/recuperar` significaría aceptar el correo que teclee cualquiera
 * que sepa un número de empleado, y esos números no son secretos: se los saben
 * entre compañeros. Quien lo escribiera recibiría el enlace y se quedaría con
 * la cuenta ajena.
 *
 * El momento correcto es este: se captura mientras la persona TODAVÍA puede
 * entrar, para que el día que olvide su PIN el correo ya esté ahí.
 *
 * Se puede posponer. Obligar bloquearía el acceso a alguien que solo quiere
 * fichar su checklist, y volverá a aparecer en el siguiente inicio de sesión.
 */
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
      initial={{ opacity: 0, x: 48 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -48 }}
      transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
    >
      <form onSubmit={submit} className="w-full">
        <div className="mb-1 flex items-center gap-2">
          <Mail className="text-volt" size={16} />
          <span className="text-sm font-semibold text-volt">Tu correo</span>
        </div>
        <p className="mb-5 text-sm leading-relaxed text-muted">
          {name ? `${name}, ` : ""}déjanos tu correo. Es la única forma de recuperar tu acceso solo si algún día
          olvidas tu PIN. Sin él tendrás que pedirle a tu gerente que te lo restablezca.
        </p>

        <input
          id="login-email"
          aria-label="Correo electrónico"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoFocus
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="tucorreo@ejemplo.com"
          className="mb-4 w-full rounded-xl border px-4 py-3 text-base"
        />

        {error ? <p role="alert" className="mb-3 text-sm font-semibold">{error}</p> : null}

        <button
          type="submit"
          disabled={busy}
          className={styles.primary}
        >
          {busy ? "Guardando…" : "Guardar y entrar"}
        </button>
        <button
          type="button"
          onClick={onSkip}
          disabled={busy}
          className={styles.back}
        >
          Ahora no
        </button>
      </form>
    </motion.div>
  );
}
