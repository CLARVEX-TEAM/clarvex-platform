"use client";

import { motion } from "framer-motion";
import styles from "./login.module.css";

export function ConfirmStep({
  confirmPin,
  pin,
  error,
  onChange
}: {
  confirmPin: string;
  pin: string;
  error: string;
  onChange: (value: string) => void;
}) {
  const mismatch = confirmPin.length === 4 && confirmPin !== pin;

  return (
    <motion.div
      key="confirm"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="text-center"
    >
      <h2 className="text-[26px] font-semibold tracking-[-0.03em] text-ink">Confirma tu PIN</h2>
      <p className="mx-auto mt-3 max-w-[30ch] text-sm leading-6 text-muted">Escríbelo una vez más para confirmar que coincide.</p>

      <label htmlFor="login-confirm-pin" className="sr-only">Confirma tu PIN de 4 dígitos</label>
      <input
        id="login-confirm-pin"
        name="confirm-pin"
        data-testid="confirm-pin-input"
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="new-password"
        enterKeyHint="done"
        autoFocus
        maxLength={4}
        value={confirmPin}
        onChange={(event) => onChange(event.target.value)}
        placeholder="••••"
        aria-invalid={mismatch || Boolean(error)}
        className={styles.pinField}
      />

      <p className="mt-3 text-xs leading-5 text-muted">Se abrirá el teclado de tu dispositivo.</p>
      {mismatch ? <p role="alert" className="mt-4 text-sm font-semibold text-red-600 dark:text-red-400">Los PIN no coinciden.</p> : null}
      {error ? <p role="alert" className="mt-4 text-sm font-semibold text-red-600 dark:text-red-400">{error}</p> : null}
    </motion.div>
  );
}
