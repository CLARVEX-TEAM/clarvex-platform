"use client";

import { MotionConfig } from "framer-motion";
import { ShieldCheck } from "lucide-react";
import { ClarvexIcon } from "@/components/ClarvexIcon";
import styles from "./login.module.css";

export function LoginShell({ children, employee }: { children: React.ReactNode; employee: boolean }) {
  return (
    <MotionConfig reducedMotion="user">
      <main className={styles.page}>
        <div className={styles.center}>
          <div className={styles.brandMark} aria-label="Clarvex Team">
            <span className={styles.logo}><ClarvexIcon size={30} /></span>
            <span className={styles.brandName}>CLARVEX <span>TEAM</span></span>
          </div>

          <section className={styles.formCard} data-testid={employee ? "employee-card" : undefined}>
            {children}
          </section>

          <div className={styles.secure}>
            <ShieldCheck size={15} />
            <span>Acceso privado para tu equipo</span>
          </div>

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
