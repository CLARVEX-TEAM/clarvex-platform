"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import styles from "./login.module.css";

export function PinStep({
  pin,
  requiresPinSetup,
  error,
  onChange
}: {
  pin: string;
  requiresPinSetup: boolean;
  error: string;
  onChange: (value: string) => void;
}) {
  return (
    <motion.div
      key="pin"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="text-center"
    >
      <h2 className="text-[26px] font-semibold tracking-[-0.03em] text-ink">Tu PIN personal</h2>
      <p className="mx-auto mt-3 max-w-[30ch] text-sm leading-6 text-muted">
        {requiresPinSetup ? "Crea un PIN de 4 dígitos para proteger tu cuenta." : "Escribe los 4 dígitos para entrar a tu espacio de trabajo."}
      </p>

      <label htmlFor="login-pin" className="sr-only">PIN personal de 4 dígitos</label>
      <input
        id="login-pin"
        name="pin"
        data-testid="pin-input"
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete={requiresPinSetup ? "new-password" : "current-password"}
        enterKeyHint="done"
        autoFocus
        maxLength={4}
        value={pin}
        onChange={(event) => onChange(event.target.value)}
        placeholder="••••"
        aria-invalid={Boolean(error)}
        className={styles.pinField}
      />

      <p className="mt-3 text-xs leading-5 text-muted">Se abrirá el teclado de tu dispositivo.</p>
      {error ? <p role="alert" className="mt-4 text-sm font-semibold text-red-600 dark:text-red-400">{error}</p> : null}

      {!requiresPinSetup ? (
        <p className="mt-5 text-xs text-muted">
          <Link href="/recuperar" className="font-semibold text-volt underline-offset-4 hover:underline focus-visible:underline">
            ¿Olvidaste tu PIN?
          </Link>
        </p>
      ) : null}
    </motion.div>
  );
}
