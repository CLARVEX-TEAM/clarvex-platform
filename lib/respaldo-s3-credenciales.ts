/**
 * Con qué credenciales se sube la copia cruzada de los respaldos a S3.
 *
 * Es el mismo camino que ya recorrió Bedrock (`lib/bedrock-credenciales.ts`):
 * el usuario IAM `clarvex-backup` tiene una llave PERMANENTE en el `.env` del
 * servidor desde agosto. El servidor corre en EC2 y su rol puede llevar el
 * mismo permiso (solo `s3:PutObject` en `backups/*` y `backups-servicios/*`),
 * así que la llave sobra: una llave que no existe no se puede filtrar.
 *
 * - Con las dos llaves en el entorno se usan ellas, igual que antes. Mandan
 *   sobre el rol para poder volver atrás quitando una variable.
 * - Con `BACKUP_S3_USE_INSTANCE_ROLE=1` y sin llaves, se omiten las
 *   credenciales y el SDK las toma del rol de la instancia.
 * - Sin nada de eso, no hay copia en S3 (el respaldo de R2 sigue igual).
 *
 * ⚠️ El rol se pide EXPLÍCITAMENTE, no se deduce de que falten las llaves: una
 * máquina de desarrollo sin `.env` se pondría a buscar credenciales y a
 * comerse los tiempos de espera del SDK.
 *
 * ⚠️ Se lee al decidir, no al cargar el módulo (ver la nota de Bedrock).
 */
export type CredencialesRespaldo =
  | { modo: "llaves"; accessKeyId: string; secretAccessKey: string }
  | { modo: "rol" }
  | null;

export function credencialesRespaldoS3(): CredencialesRespaldo {
  const accessKeyId = process.env.BACKUP_S3_ACCESS_KEY_ID ?? "";
  const secretAccessKey = process.env.BACKUP_S3_SECRET_ACCESS_KEY ?? "";
  if (accessKeyId && secretAccessKey) return { modo: "llaves", accessKeyId, secretAccessKey };
  if (process.env.BACKUP_S3_USE_INSTANCE_ROLE === "1") return { modo: "rol" };
  return null;
}

/** Lo que va al constructor de `S3Client`: con el rol, nada. */
export function credencialesDelCliente(
  credenciales: Exclude<CredencialesRespaldo, null>
): { credentials?: { accessKeyId: string; secretAccessKey: string } } {
  return credenciales.modo === "llaves"
    ? { credentials: { accessKeyId: credenciales.accessKeyId, secretAccessKey: credenciales.secretAccessKey } }
    : {};
}
