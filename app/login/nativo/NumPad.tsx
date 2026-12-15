"use client";

import { Delete } from "lucide-react";
import { RippleButton } from "@/components/animate-ui/RippleButton";
import styles from "../login.module.css";

export function NumPad({ onKey, busy }: { onKey: (k: string) => void; busy: boolean }) {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"] as const;
  return (
    <div className={styles.keypad}>
      {keys.map((k) => k === "" ? <div key="empty" /> : (
        <RippleButton
          key={k}
          type="button"
          disabled={busy}
          aria-label={k === "del" ? "Borrar último dígito" : undefined}
          tapScale={0.96}
          onPointerDown={(event) => {
            event.preventDefault();
            if (!busy) onKey(k);
          }}
          onClick={(event) => {
            // Activaciones del teclado o lector de pantalla sin pointerdown.
            if (!busy && event.detail === 0) onKey(k);
          }}
        >
          {k === "del" ? <Delete size={22} /> : k}
        </RippleButton>
      ))}
    </div>
  );
}
