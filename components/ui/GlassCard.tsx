"use client";

import { motion } from "framer-motion";
import type { HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";
import { useSuperficiePwa } from "@/lib/superficie-pwa";

// Card de contenido: quieta por defecto. El movimiento es feedback de estado
// (botones, toggles), no decoración; la entrada de página la da AppFrame.
// Sigue siendo motion.section para que un caller pueda animarla explícitamente.
export function GlassCard({ children, className = "", ...props }: Omit<HTMLMotionProps<"section">, "children"> & { children: React.ReactNode }) {
  const pwa = useSuperficiePwa();
  return (
    <motion.section
      {...props}
      className={cn(pwa
        ? "app-card rounded-[24px] border border-line bg-card p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04),0_4px_12px_rgba(0,0,0,0.03)] transition-shadow duration-200 hover:shadow-[0_4px_6px_rgba(0,0,0,0.05),0_10px_24px_rgba(0,0,0,0.06)]"
        : "app-card solid-card rounded-[28px] p-3.5 shadow-glass", className)}
    >
      {children}
    </motion.section>
  );
}

export const Card = GlassCard;
