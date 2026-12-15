"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { PinDots } from "./PinDots";
import { NumPad } from "./NumPad";
import styles from "../login.module.css";

export function PinStep({
  pin, requiresPinSetup, error, physicalKeyboard, onKey, onBack, busy, confirming
}: {
  pin: string;
  requiresPinSetup: boolean;
  error: string;
  physicalKeyboard: boolean;
  onKey: (k: string) => void;
  onBack: () => void;
  busy: boolean;
  confirming?: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="text-center"
    >
      <h1 className={styles.title}>{confirming ? "Confirma tu PIN" : requiresPinSetup ? "Crea tu PIN" : "Ingresa tu PIN"}</h1>
      <p className={styles.description}>
        {confirming ? "Ingresa el mismo PIN de nuevo." : requiresPinSetup ? "Elige cuatro dígitos." : "Usa tus cuatro dígitos."}
      </p>
      <div className="mt-4"><PinDots filled={pin.length} /></div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {!requiresPinSetup && (
        <Link href="/recuperar" className={styles.recovery}>¿Olvidaste tu PIN?</Link>
      )}
      {physicalKeyboard ? (
        <p className={styles.description}>Escribe tu PIN con el teclado.</p>
      ) : (
        <NumPad onKey={onKey} busy={busy} />
      )}
      <button type="button" className={styles.back} onClick={onBack} disabled={busy}>← Volver</button>
    </motion.div>
  );
}
