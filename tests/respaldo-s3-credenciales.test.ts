import assert from "node:assert/strict";
import test from "node:test";
import { credencialesDelCliente, credencialesRespaldoS3 } from "../lib/respaldo-s3-credenciales";

function conEntorno(vars: Record<string, string | undefined>, fn: () => void) {
  const claves = ["BACKUP_S3_ACCESS_KEY_ID", "BACKUP_S3_SECRET_ACCESS_KEY", "BACKUP_S3_USE_INSTANCE_ROLE"];
  const antes = Object.fromEntries(claves.map((k) => [k, process.env[k]]));
  for (const k of claves) delete process.env[k];
  Object.assign(process.env, Object.fromEntries(Object.entries(vars).filter(([, v]) => v !== undefined)));
  try { fn(); } finally {
    for (const k of claves) { if (antes[k] === undefined) delete process.env[k]; else process.env[k] = antes[k]; }
  }
}

test("con las dos llaves se usan las llaves, aunque el rol esté pedido", () => {
  conEntorno({ BACKUP_S3_ACCESS_KEY_ID: "a", BACKUP_S3_SECRET_ACCESS_KEY: "b", BACKUP_S3_USE_INSTANCE_ROLE: "1" }, () => {
    const c = credencialesRespaldoS3();
    assert.equal(c?.modo, "llaves");
    assert.deepEqual(credencialesDelCliente(c!), { credentials: { accessKeyId: "a", secretAccessKey: "b" } });
  });
});

test("sin llaves y con el rol pedido, el cliente va SIN credenciales (el SDK toma el rol)", () => {
  conEntorno({ BACKUP_S3_USE_INSTANCE_ROLE: "1" }, () => {
    const c = credencialesRespaldoS3();
    assert.equal(c?.modo, "rol");
    assert.deepEqual(credencialesDelCliente(c!), {});
  });
});

test("el rol NO se deduce de que falten las llaves", () => {
  conEntorno({}, () => assert.equal(credencialesRespaldoS3(), null));
  conEntorno({ BACKUP_S3_ACCESS_KEY_ID: "a" }, () => assert.equal(credencialesRespaldoS3(), null));
});
