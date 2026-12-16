"use client";

import { motion } from "framer-motion";
import { BadgeCheck, LogIn } from "lucide-react";
import { Button } from "@/components/ui";

export function ReadyStep({
  error,
  onEnter
}: {
  error: string;
  onEnter: () => void;
}) {
  return (
    <motion.div
      key="ready"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="py-4 text-center">
        <div className="mx-auto mb-5 grid size-16 place-items-center rounded-[1.35rem] border border-volt/30 bg-volt/10 text-volt">
          <BadgeCheck size={28} />
        </div>
        <h2 className="text-2xl font-semibold text-ink">
          Listo para operar
        </h2>
        <p className="mt-2 text-sm text-muted">
          Tu PIN está guardado y tu sesión está activa.
        </p>
        {error ? <p role="alert" className="mt-3 text-sm font-semibold">{error}</p> : null}
        <Button
          className="mt-6 w-full rounded-2xl"
          variant="primary"
          icon={<LogIn size={17} />}
          onClick={onEnter}
        >
          Entrar a CLARVEX
        </Button>
      </div>
    </motion.div>
  );
}
