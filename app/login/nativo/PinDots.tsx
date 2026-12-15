"use client";

import { motion } from "framer-motion";

export function PinDots({ filled }: { filled: number }) {
  return (
    <div role="status" aria-label={`${filled} de 4 dígitos`} className="flex justify-center gap-4 py-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <motion.div
          key={i}
          animate={i === filled - 1 && filled > 0 ? { scale: [1, 1.4, 1] } : { scale: 1 }}
          transition={{ duration: 0.18 }}
          className={`size-4 rounded-full transition-colors duration-150 ${
            i < filled
              ? "bg-[#214ad9] dark:bg-[#a6d9ff]"
              : "bg-[#d4ddef] dark:bg-slate-700"
          }`}
        />
      ))}
    </div>
  );
}
