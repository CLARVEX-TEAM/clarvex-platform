import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { fotoChica } from "@/lib/foto-chica";

test("una foto de cámara sale chica y derecha", async () => {
  // Ruido, que casi no se comprime: pesa como una foto de verdad.
  const ruido = Buffer.from(Array.from({ length: 1600 * 1200 * 3 }, (_, i) => (i * 7919 + (i >> 5) * 31) % 256));
  const camara = await sharp(ruido, { raw: { width: 1600, height: 1200, channels: 3 } }).withMetadata({ orientation: 6 }).jpeg({ quality: 95 }).toBuffer();
  const { cuerpo, tipo } = await fotoChica(camara, "image/jpeg");
  const { width, height, orientation } = await sharp(cuerpo).metadata();
  assert.equal(tipo, "image/webp");
  assert.ok(cuerpo.length < camara.length / 4);
  // Acostada en el archivo, parada en la mano: el giro ya va aplicado.
  assert.deepEqual([width, height, orientation], [384, 512, undefined]);
});

test("lo que no es una foto se devuelve igual, sin abrirlo", async () => {
  const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>");
  assert.deepEqual(await fotoChica(svg, "image/svg+xml"), { cuerpo: svg, tipo: "image/svg+xml" });
});
