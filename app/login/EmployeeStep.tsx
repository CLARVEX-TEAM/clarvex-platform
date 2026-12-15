"use client";

import { motion } from "framer-motion";
import { ArrowRight, UserRound } from "lucide-react";
import { RippleButton } from "@/components/animate-ui/RippleButton";
import styles from "./login.module.css";

export function EmployeeStep({
  employeeNumber, setEmployeeNumber, onSubmit, error, busy
}: {
  employeeNumber: string;
  setEmployeeNumber: (v: string) => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  error: string;
  busy: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <h1 className={styles.title}>Bienvenido</h1>
      <p className={styles.description}>Ingresa tu número de empleado para continuar.</p>

      <form className="mt-6 text-left" onSubmit={onSubmit} aria-busy={busy}>
        <label htmlFor="employee-number" className="block text-sm font-semibold">Número de empleado</label>
        <div className={styles.field}>
          <UserRound size={17} aria-hidden="true" />
          <input
            id="employee-number"
            type="tel"
            value={employeeNumber}
            onChange={(e) => setEmployeeNumber(e.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            autoComplete="username"
            enterKeyHint="go"
            readOnly={busy}
            placeholder="Ej. 81893"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "employee-error" : undefined}
          />
        </div>
        {error && <p id="employee-error" role="alert" className={styles.error}>{error}</p>}
        <RippleButton
          className={`${styles.primary} mt-4`}
          type="submit"
          tapScale={0.98}
          disabled={busy || !employeeNumber}
        >
          {busy ? "Consultando…" : "Continuar"} {!busy && <ArrowRight size={18} aria-hidden="true" />}
        </RippleButton>
      </form>
    </motion.div>
  );
}
