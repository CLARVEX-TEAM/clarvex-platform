"use client";

import { MotionConfig } from "framer-motion";
import { ShieldCheck } from "lucide-react";
import { BrandIntro } from "@/components/BrandIntro";
import { ClarvexIcon } from "@/components/ClarvexIcon";
import { MarcaClarvex } from "@/components/MarcaClarvex";
import styles from "./login.module.css";

export function LoginShell({ children, step }: {
  children: React.ReactNode;
  step: "employee" | "greeting" | "pin" | "confirm" | "profile" | "ready" | "email";
}) {
  const welcome = step === "employee" || step === "greeting";
  return (
    <MotionConfig reducedMotion="user">
      <main className={styles.page}>
        <div className={styles.center} data-welcome={welcome || undefined}>
          {welcome ? <BrandIntro /> : (
            <div className={styles.brandMark}>
              <span aria-hidden="true"><ClarvexIcon size={38} /></span>
              <MarcaClarvex alto={19} />
            </div>
          )}

          <section className={styles.formCard} data-testid={step === "employee" ? "employee-card" : undefined}>
            {children}
          </section>

          {step === "employee" && (
            <div className={styles.secure}>
              <ShieldCheck size={15} aria-hidden="true" />
              Acceso privado
            </div>
          )}

          <footer className={styles.footer}>
            <div>
              <a href="/privacidad">Aviso de privacidad</a>
              <span aria-hidden="true">·</span>
              <a href="/terminos">Términos de uso</a>
            </div>
            <p>© {new Date().getFullYear()} CLARVEX · Jesús Adrián Hernández Luna.</p>
          </footer>
        </div>
      </main>
    </MotionConfig>
  );
}
