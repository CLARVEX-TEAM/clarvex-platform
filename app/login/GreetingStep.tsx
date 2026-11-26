"use client";

import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, KeyRound } from "lucide-react";
import type { PreAuthUser } from "@/lib/auth";
import { AnimatedFingerprint } from "@/components/animate-ui/AnimatedFingerprint";
import { RippleButton } from "@/components/animate-ui/RippleButton";

export function GreetingStep({
  user,
  greeting,
  busy,
  error,
  onBiometricLogin,
  onPinLogin,
  onBack
}: {
  user: PreAuthUser;
  greeting: { text: string; Icon: LucideIcon };
  busy: boolean;
  error: string;
  onBiometricLogin: () => void;
  onPinLogin: () => void;
  onBack: () => void;
}) {
  const GreetingIcon = greeting.Icon;
  return (
    <motion.div
      key="greeting"
      initial={{ opacity: 0, x: 32 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -32 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="text-center"
    >
      <div className="mx-auto grid size-20 place-items-center rounded-[22px] bg-volt text-2xl font-semibold text-white shadow-[0_10px_28px_rgb(0_102_255/0.2)]">
        {user.avatar}
      </div>
      <p className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted">
        {greeting.text} <GreetingIcon size={15} />
      </p>
      <h2 className="mt-1 text-2xl font-semibold tracking-[-0.035em] text-ink">{user.name}</h2>
      <p className="mt-2 text-sm text-muted">Qué gusto verte de nuevo.</p>

      <div className="mt-7 space-y-3">
        {user.biometricEnabled ? (
          <RippleButton
            tapScale={0.98}
            type="button"
            onClick={onBiometricLogin}
            disabled={busy}
            aria-label="Entrar con autenticación biométrica"
            className="flex min-h-13 w-full items-center justify-center gap-2 rounded-[14px] bg-volt text-[15px] font-semibold text-white transition disabled:opacity-55"
          >
            <AnimatedFingerprint size={19} animate={busy} /> Entrar con Huella
          </RippleButton>
        ) : null}

        {user.biometricEnabled ? (
          <div className="flex items-center gap-3 py-1" aria-hidden="true">
            <span className="h-px flex-1 bg-line" />
            <span className="text-[11px] text-muted">o</span>
            <span className="h-px flex-1 bg-line" />
          </div>
        ) : null}

        <motion.button
          whileTap={{ scale: 0.98 }}
          type="button"
          onClick={onPinLogin}
          className="flex min-h-13 w-full items-center justify-center gap-2 rounded-[14px] border border-line bg-panel/60 text-[15px] font-semibold text-volt transition hover:bg-panel"
        >
          <KeyRound size={18} /> Entrar con PIN
        </motion.button>
      </div>

      {error ? <p role="alert" className="mt-4 text-sm font-semibold text-red-600 dark:text-red-400">{error}</p> : null}
      <button type="button" onClick={onBack} className="mx-auto mt-6 flex min-h-11 items-center gap-1.5 text-xs font-semibold text-muted transition hover:text-ink">
        <ArrowLeft size={14} /> Cambiar de empleado
      </button>
    </motion.div>
  );
}
