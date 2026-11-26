"use client";

import { motion } from "framer-motion";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui";

export function EmployeeStep({
  employeeNumber,
  setEmployeeNumber,
  onSubmit,
  error,
  busy
}: {
  employeeNumber: string;
  setEmployeeNumber: (v: string) => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  error: string;
  busy: boolean;
}) {
  return (
    <motion.div
      key="employee"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -14 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="text-center"
    >
      <span className="block text-2xl font-semibold tracking-[-0.035em] text-ink">Bienvenido</span>
      <p className="mt-2 text-sm leading-6 text-muted">Ingresa tu número de empleado para continuar a tu espacio de trabajo.</p>

      <form className="mt-7 space-y-4 text-left" onSubmit={onSubmit} aria-busy={busy}>
        <label htmlFor="employee-number" className="block text-xs font-semibold text-ink">Número de empleado</label>
        <input
          id="employee-number"
          type="tel"
          value={employeeNumber}
          onChange={(e) => setEmployeeNumber(e.target.value.replace(/\D/g, ""))}
          inputMode="numeric"
          autoComplete="username"
          autoFocus
          placeholder="ej. 81893"
          className="min-h-14 w-full rounded-[14px] border border-line bg-panel px-4 text-lg font-semibold tracking-[0.08em] text-ink outline-none transition placeholder:font-normal placeholder:tracking-normal placeholder:text-muted focus:border-volt focus:ring-4 focus:ring-volt/10"
        />
        <p className="text-xs leading-5 text-muted">Es el mismo número que usas para registrar tu asistencia.</p>
        {error ? <p role="alert" className="text-sm font-semibold text-red-600 dark:text-red-400">{error}</p> : null}
        <Button
          className="min-h-13 w-full rounded-[14px] text-base"
          type="submit"
          variant="primary"
          loading={busy}
          disabled={busy || !employeeNumber}
        >
          Continuar
        </Button>
      </form>

      <div className="mt-6 flex items-center justify-center gap-2 border-t border-line pt-5 text-xs text-muted">
        <ShieldCheck size={15} className="text-volt" />
        <span>Tu acceso es privado y está protegido.</span>
      </div>
    </motion.div>
  );
}
