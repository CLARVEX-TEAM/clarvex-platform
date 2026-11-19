import assert from "node:assert/strict";
import test from "node:test";

import {
  avisoAGerencia,
  extraerMensajeDeGrupo,
  groseriaEn,
  leerVeredicto,
  normalizarParaBuscar,
  tocaAvisarEnGrupo
} from "@/lib/moderacion-grupo";

const GRUPO = "120363000000000000@g.us";

function evento(message: Record<string, unknown>, key: Record<string, unknown> = {}) {
  return {
    event: "messages.upsert",
    data: {
      key: { remoteJid: GRUPO, fromMe: false, id: "ABC123", participant: "111@lid", participantAlt: "5218100000001@s.whatsapp.net", ...key },
      pushName: "Persona",
      message
    }
  };
}

test("groserías: casa la palabra, no lo que se le parece", () => {
  for (const t of ["eres un pendejo", "no mames", "q pinche calor", "PUTA madre", "ya vete a la verga", "chingada madre"]) {
    assert.ok(groseriaEn(t), t);
  }
  for (const t of ["me da vergüenza", "la computadora no prende", "mi mamá viene", "hay que pitar", "buenos días equipo", "disputa del turno", "culminó el inventario"]) {
    assert.equal(groseriaEn(t), null, t);
  }
});

test("groserías disfrazadas también se atrapan", () => {
  assert.ok(groseriaEn("p3nd3j0"));
  assert.ok(groseriaEn("pendejooooo"));
  assert.ok(groseriaEn("p.u.t.o"));
  assert.ok(groseriaEn("p u t o"));
  assert.equal(normalizarParaBuscar("Cabróóón"), "cabron");
});

test("solo el grupo configurado, y nunca lo que manda el propio bot", () => {
  assert.equal(extraerMensajeDeGrupo(evento({ conversation: "hola" }), "otro@g.us"), null);
  assert.equal(extraerMensajeDeGrupo(evento({ conversation: "hola" }, { fromMe: true }), GRUPO), null);
  assert.equal(extraerMensajeDeGrupo(evento({ conversation: "hola" }), ""), null);
  // Sin participante no se puede borrar para todos.
  assert.equal(extraerMensajeDeGrupo(evento({ conversation: "hola" }, { participant: undefined }), GRUPO), null);
});

test("reacciones, encuestas y audios no se moderan", () => {
  assert.equal(extraerMensajeDeGrupo(evento({ reactionMessage: { text: "😂" } }), GRUPO), null);
  assert.equal(extraerMensajeDeGrupo(evento({ pollUpdateMessage: {} }), GRUPO), null);
  assert.equal(extraerMensajeDeGrupo(evento({ audioMessage: { mimetype: "audio/ogg" } }), GRUPO), null);
});

test("distingue texto, sticker, foto y video", () => {
  const texto = extraerMensajeDeGrupo(evento({ extendedTextMessage: { text: "hola equipo" } }), GRUPO);
  assert.equal(texto?.tipo, "texto");
  assert.equal(texto?.participante, "111@lid");

  const sticker = extraerMensajeDeGrupo(evento({ stickerMessage: { mimetype: "image/webp", isAnimated: false } }), GRUPO);
  assert.equal(sticker?.tipo, "sticker");
  assert.equal(sticker?.mediaMime, "image/webp");
  assert.ok(sticker?.mediaMessage);

  const foto = extraerMensajeDeGrupo(evento({ imageMessage: { mimetype: "image/jpeg", caption: "mira" } }), GRUPO);
  assert.equal(foto?.tipo, "imagen");
  assert.equal(foto?.texto, "mira");

  const video = extraerMensajeDeGrupo(evento({ videoMessage: { jpegThumbnail: "AAAA", caption: null } }), GRUPO);
  assert.equal(video?.tipo, "video");
  assert.equal(video?.miniatura, "AAAA");
});

test("un veredicto que no se entiende NO borra", () => {
  assert.deepEqual(leerVeredicto('```json\n{"borrar": true, "motivo": "tenía groserías"}\n```'), { borrar: true, motivo: "tenía groserías" });
  assert.equal(leerVeredicto("no sé"), null);
  assert.equal(leerVeredicto('{"borrar": "sí"}'), null);
  assert.equal(leerVeredicto('{"borrar": false}')?.borrar, false);
});

test("el aviso al grupo sale una vez por persona cada 10 minutos", () => {
  const memoria = new Map<string, number>();
  assert.equal(tocaAvisarEnGrupo("a@lid", 0, memoria), true);
  assert.equal(tocaAvisarEnGrupo("a@lid", 60_000, memoria), false);
  assert.equal(tocaAvisarEnGrupo("b@lid", 60_000, memoria), true);
  assert.equal(tocaAvisarEnGrupo("a@lid", 11 * 60_000, memoria), true);
});

test("si no se pudo borrar, gerencia lo sabe y se sugiere la causa", () => {
  const texto = avisoAGerencia({ nombre: "Ana", tipo: "sticker", motivo: "era ofensivo", texto: null, borrado: false });
  assert.match(texto, /NO pude borrarlo/);
  assert.match(texto, /administrador/);
});
