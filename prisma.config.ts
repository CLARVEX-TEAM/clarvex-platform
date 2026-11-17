import "dotenv/config";
import { defineConfig } from "prisma/config";

/*
 * Configuración de la CLI de Prisma (7+). La URL salió de `schema.prisma`.
 *
 * ⚠️ **Prisma 7 ya no carga `.env` solo.** Sin el `dotenv/config` de arriba,
 * `prisma migrate deploy` del despliegue no encontraría `DATABASE_URL` y el
 * guion se detendría antes de activar la versión. La release lleva su `.env`
 * enlazado al compartido, y el guion corre la CLI desde la propia release.
 *
 * Se lee `process.env` en vez de `env("DATABASE_URL")` a propósito: `env()`
 * LANZA si falta, y comandos que no tocan la base --`prisma generate`, que
 * corre en la CI y en máquinas sin `.env`-- tienen que poder funcionar.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts"
  },
  datasource: {
    url: process.env.DATABASE_URL ?? ""
  }
});
