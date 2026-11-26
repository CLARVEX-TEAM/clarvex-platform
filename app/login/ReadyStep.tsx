"use client";

import { motion } from "framer-motion";
import { BadgeCheck, LogIn } from "lucide-react";
import { Button } from "@/components/ui";

export function ReadyStep({ error, onEnter }: { error: string; onEnter: () => void }) {
  return (
    <motion.div
      key="ready"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="py-4 text-center"
    >
      <div className="mx-auto grid size-16 place-items-center rounded-[20px] bg-green-500/12 text-green-600 dark:text-green-400">
        <BadgeCheck size={29} />
      </div>
      <h2 className="mt-5 text-2xl font-semibold tracking-[-0.035em] text-ink">Todo listo</h2>
      <p className="mt-2 text-sm leading-6 text-muted">Tu PIN quedó guardado y tu sesión ya está activa. Puedes empezar tu jornada.</p>
      {error ? <p role="alert" className="mt-4 text-sm font-semibold text-red-600 dark:text-red-400">{error}</p> : null}
      <Button className="mt-6 min-h-13 w-full rounded-[14px]" variant="primary" icon={<LogIn size={17} />} onClick={onEnter}>
        Entrar a CLARVEX
      </Button>
    </motion.div>
  );
}
