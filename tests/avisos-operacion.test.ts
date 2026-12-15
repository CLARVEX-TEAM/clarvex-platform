import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as feedback from "../lib/feedback-equipo";

function cargar<T>(file: string, deps: Record<string, unknown>): T {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }
  }).outputText;
  vm.runInNewContext(code, {
    exports, require: (id: string) => {
      assert.ok(id in deps, id);
      return deps[id];
    }, process: { env: {} }, console: { warn() {}, error() {} }
  });
  return exports as T;
}

test("un dispositivo ausente o rechazado no se registra como push aceptado", async () => {
  let tokens: string[] = [];
  let aceptados = 0;
  const prisma = { deviceToken: { findMany: async () => tokens.map(token => ({ token })) } };
  const push = cargar<typeof import("../lib/push")>("lib/push.ts", {
    "web-push": {}, "@/lib/prisma": { prisma },
    "@/lib/push-fcm": { enviarPorFcm: async () => ({ enviados: aceptados, caducados: [] }) }
  });
  const { enviarSemanal } = cargar<typeof import("../lib/whatsapp-semanal")>("lib/whatsapp-semanal.ts", {
    "@/lib/prisma": { prisma }, "@/lib/push": push, "./sales-capture": {},
    "node:crypto": {}, "@/lib/store-people": {}, "@/lib/avisos-venta": {},
    "@/lib/whatsapp-canal": {}, "@/lib/whatsapp-aviso": {}, "@/lib/whatsapp-media": {}
  });
  const enviar = () => enviarSemanal({
    userId: "u", texto: "", textoSinTarjeta: "", telefonos: new Map(), nombreArchivo: "",
    tarjeta: async () => Buffer.alloc(0), push: { title: "Horario", body: "", tag: "horario", url: "/horarios" }
  });
  assert.equal(await enviar(), "sinEntrega");
  tokens = ["aparato"];
  assert.equal(await enviar(), "sinEntrega");
  aceptados = 1;
  assert.equal(await enviar(), "push");
});

test("la encuesta no guarda nada después de la ventana y marca lo que quedó en duda", async () => {
  const escritos: string[] = [];
  const prisma = {
    retailAlertLog: { findFirst: async () => ({ id: "ped", createdAt: new Date(0) }), createMany: async () => ({ count: 1 }) },
    auditLog: { create: async ({ data }: { data: { detail: string } }) => escritos.push(data.detail) }
  };
  const { registrarFeedback } = cargar<typeof import("../lib/feedback-equipo-db")>("lib/feedback-equipo-db.ts",
    { "@/lib/prisma": { prisma }, "@/lib/feedback-equipo": feedback });
  const base = { storeId: "s", userId: "u", nombre: "Ana", esAudio: true, ahora: new Date(3600000) };
  assert.ok(await registrarFeedback({ ...base, texto: "Mi opinión, menos alertas" }));
  assert.equal((await registrarFeedback({ ...base, texto: "Son muchos avisos", tipo: "opinion" }))?.agradecer, true);
  assert.equal((await registrarFeedback({ ...base, esAudio: false, texto: "está raro", tipo: "duda" }))?.agradecer, false);
  assert.equal(await registrarFeedback({ ...base, texto: "Mi opinión, más alertas", ahora: new Date(73 * 3600000) }), null);
  assert.deepEqual(escritos, ["(nota de voz) menos alertas", "(nota de voz) Son muchos avisos", "(por confirmar) está raro"]);
});
