"use client";

import { motion } from "framer-motion";
import { ArrowLeft, KeyRound } from "lucide-react";
import type { PreAuthUser } from "@/lib/auth";
import { AnimatedFingerprint } from "@/components/animate-ui/AnimatedFingerprint";
import { RippleButton } from "@/components/animate-ui/RippleButton";
import styles from "./login.module.css";

export function GreetingStep({
  user, busy, error, onBiometricLogin, onPinLogin, onBack
}: {
  user: PreAuthUser;
  busy: boolean;
  error: string;
  onBiometricLogin: () => void;
  onPinLogin: () => void;
  onBack: () => void;
}) {
  // Antes de iniciar sesión solo usamos el nombre del saludo. Sin foto, tienda ni rol.
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <h1 aria-live="polite" className={styles.title}>Hola, {user.name}</h1>
      <p className={styles.description}>Qué gusto verte de nuevo.</p>

      <div className="mt-7 space-y-3">
        {user.biometricEnabled && (
          <RippleButton
            tapScale={0.98}
            type="button"
            onClick={onBiometricLogin}
            disabled={busy}
            aria-label="Entrar con autenticación biométrica"
            className={styles.primary}
          >
            <AnimatedFingerprint size={19} animate={busy} /> Entrar con huella
          </RippleButton>
        )}
        <motion.button
          whileTap={{ scale: 0.98 }}
          type="button"
          onClick={onPinLogin}
          disabled={busy}
          className={user.biometricEnabled ? styles.secondary : styles.primary}
        >
          <KeyRound size={18} aria-hidden="true" /> Entrar con PIN
        </motion.button>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <button type="button" disabled={busy} onClick={onBack} className={styles.back}>
        <ArrowLeft size={15} aria-hidden="true" /> Cambiar de empleado
      </button>
    </motion.div>
  );
}
