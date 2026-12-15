import assert from "node:assert/strict";
import test from "node:test";
import { comunicadosDeLosAvisos, recordatorioDeComunicados } from "../lib/comunicado-lectura";

const hora = (h: string) => new Date(`2026-12-10T${h}Z`);
const aviso = (body: string, h: string, type = "NEW_ANNOUNCEMENT") => ({ type, body, createdAt: hora(h) });

test("leer la notificación encuentra su comunicado y solo el suyo", () => {
  const comunicados = [
    { id: "hoy", title: "Promoción", createdAt: hora("18:00:00") },
    { id: "antes", title: "Promoción", createdAt: hora("09:00:00") },
    { id: "otro", title: "Horarios", createdAt: hora("18:00:00") }
  ];
  assert.deepEqual(comunicadosDeLosAvisos([aviso("Promoción", "18:00:01")], comunicados), ["hoy"]);
  assert.deepEqual(comunicadosDeLosAvisos([aviso("Promoción", "18:00:01", "COMMENT_ADDED")], comunicados), []);
  assert.deepEqual(comunicadosDeLosAvisos([], comunicados), []);
});

test("el recordatorio junta los comunicados en un solo mensaje", () => {
  assert.match(recordatorioDeComunicados("SOPHIA CORONA", ["Promoción"]), /SOPHIA, te falta confirmar el comunicado «Promoción»\. Ábrelo/);
  const varios = recordatorioDeComunicados("SOPHIA", ["Promoción", "Horarios"]);
  assert.match(varios, /2 comunicados:\n• Promoción\n• Horarios/);
});
