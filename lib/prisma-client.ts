import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

/*
 * La ÚNICA puerta al cliente de Prisma.
 *
 * Desde Prisma 7 el cliente se genera dentro del proyecto
 * (`lib/generated/prisma`) y ya no vive en `@prisma/client`. Todo el código
 * importa tipos, enums y `Prisma` de aquí, y crea clientes con
 * `nuevoClientePrisma`, para que el día que cambie la ruta o el adaptador se
 * toque un solo archivo.
 */
export * from "./generated/prisma/client";

/**
 * Un cliente conectado por el adaptador de `pg`, que Prisma 7 exige.
 *
 * ⚠️ La URL se lee AL CREAR, no al importar este archivo: `lib/prisma.ts`
 * reescribe `DATABASE_URL` para las pruebas de integración antes de llamar
 * aquí, y congelarla al cargar el módulo apuntaría a la base equivocada.
 */
export function nuevoClientePrisma(url: string | undefined = process.env.DATABASE_URL): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}
