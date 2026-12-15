import assert from "node:assert/strict";
import test from "node:test";
import { camposBitacora, guardarRegistro, type ProgresoRegistro } from "../lib/guardar-bitacora";

test("un rechazo de validación permite corregir cada paso sin repetir los confirmados", async t => {
  let progreso: ProgresoRegistro | null = null;
  const borrador = {
    category: "Cierre", description: "x", comment: "Inicial",
    evidence: new File(["imagen"], "foto.jpg"), evidenceNote: "Inicial"
  };
  const guardar = () => guardarRegistro(borrador, progreso, paso => { progreso = paso; });
  const campos = () => camposBitacora(progreso, false);
  const recibidos: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (init.body instanceof FormData) {
      recibidos.push(String(init.body.get("note")));
    } else {
      const body = JSON.parse(String(init.body));
      recibidos.push(body.description ?? body.body);
    }
    if (recibidos.length % 2) return Response.json({ error: "Corrige el campo" }, { status: 400 });
    return Response.json(url === "/api/logs" ? { logEntry: { id: "uno" } } : {});
  });
  await assert.rejects(guardar(), /Corrige el campo/);
  assert.equal(campos().registroBloqueado, false);
  borrador.description = "Cierre completo";
  await assert.rejects(guardar(), /Corrige el campo/);
  assert.equal(campos().registroBloqueado, true);
  assert.equal(campos().comentarioBloqueado, false);
  borrador.comment = "Comentario corregido";
  await assert.rejects(guardar(), /Corrige el campo/);
  assert.equal(campos().comentarioBloqueado, true);
  assert.equal(campos().fotoBloqueada, false);
  borrador.evidenceNote = "Nota corregida";
  assert.equal((await guardar()).id, "uno");
  assert.deepEqual(recibidos, ["x", "Cierre completo", "Inicial", "Comentario corregido", "Inicial", "Nota corregida"]);
});

test("una respuesta incompleta y un 409 en curso mantienen el texto y la clave originales", async t => {
  const envios: { clave: string | null; cuerpo: string }[] = [];
  let progreso: ProgresoRegistro | null = null;
  const guardar = (description: string) => guardarRegistro({
    category: "Cierre", description, comment: "", evidence: null, evidenceNote: ""
  }, progreso, paso => { progreso = paso; });
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    envios.push({ clave: new Headers(init.headers).get("Idempotency-Key"), cuerpo: String(init.body) });
    if (envios.length === 1) return new Response("{", { status: 201 });
    if (envios.length === 2) return Response.json({ codigo: "en-curso" }, { status: 409 });
    return Response.json({ logEntry: { id: "uno" } });
  });
  await assert.rejects(guardar("Original"), /Reintenta/);
  await assert.rejects(guardar("Otro"), /Reintenta/);
  assert.equal(camposBitacora(progreso, false).registroBloqueado, true);
  assert.equal((await guardar("Cambio")).id, "uno");
  assert.ok(envios[0].clave);
  assert.match(envios[0].cuerpo, /Original/);
  assert.deepEqual(envios, [envios[0], envios[0], envios[0]]);
});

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
