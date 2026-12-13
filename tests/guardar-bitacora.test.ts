import assert from "node:assert/strict";
import test from "node:test";
import { guardarRegistro, type ProgresoRegistro } from "../lib/guardar-bitacora";

test("Bitácora retoma la foto conservando la clave y el registro confirmado", async () => {
  const original = globalThis.fetch;
  const enviados: string[] = [];
  const claves: string[] = [];
  const borrador = {
    category: "Cierre", description: "Prueba", comment: "Comentario",
    evidence: new File(["imagen"], "foto.jpg", { type: "image/jpeg" }), evidenceNote: "Foto"
  };
  let estado: ProgresoRegistro | null = null;
  const guardar = () => guardarRegistro(borrador, estado, avance => { estado = avance; });
  globalThis.fetch = async (url, init) => {
    enviados.push(String(url));
    claves.push(new Headers(init?.headers).get("Idempotency-Key") ?? "");
    if (url === "/api/logs") return Response.json({ logEntry: { id: "registro" } });
    if (url === "/api/comments") return Response.json({});
    if (!(init?.body instanceof FormData) || init.body.get("logEntryId") !== "registro" ||
        !(init.body.get("files") instanceof File)) throw new Error("Formulario incorrecto");
    if (enviados.length === 3) throw new Error("Sin red");
    return Response.json({});
  };
  try {
    await assert.rejects(guardar(), /Registro guardado.*foto/);
    assert.equal((await guardar()).id, "registro");
    assert.deepEqual(enviados, ["/api/logs", "/api/comments", "/api/evidences/upload", "/api/evidences/upload"]);
    assert.equal(claves[2], claves[3]);
    assert.equal(new Set(claves).size, 3);
  } finally { globalThis.fetch = original; }
});
