/**
 * Baja el logo de cada marca de Beneficios y lo deja en `public/beneficios/`.
 *
 *   node --import tsx scripts/logos-beneficios.ts
 *
 * Por cada sitio de `lib/beneficios-datos.json` busca el ícono que la propia
 * marca publica para teléfonos (`apple-touch-icon`) o para el navegador, el
 * más grande que haya. Si el sitio no da uno usable, se pide al servicio de
 * íconos de Google, que solo recibe el dominio.
 *
 * ⚠️ Se guarda en el proyecto y NO se enlaza al sitio de la marca: cada
 * teléfono pediría a 200 sitios ajenos al abrir la pantalla, y cualquiera que
 * cambie su página rompería la tarjeta.
 *
 * ⚠️ Un ícono de menos de 48 px no se usa: ampliado se ve borroso, y para eso
 * es mejor el ícono de la categoría que pone la pantalla.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import type { Beneficio } from "../lib/beneficios";
import { dominioDeLogo } from "../lib/beneficios";

const RAIZ = join(__dirname, "..");
const DATOS = join(RAIZ, "lib", "beneficios-datos.json");
const DESTINO = join(RAIZ, "public", "beneficios");
const LADO = 96;
const MINIMO = 48;
const MAX_BYTES = 1_500_000;
const AGENTE = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36";

async function bajar(url: string, ms = 9000): Promise<Response | null> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": AGENTE }, redirect: "follow", signal: AbortSignal.timeout(ms) });
    return r.ok ? r : null;
  } catch {
    return null;
  }
}

/** Los íconos que declara la página, del más grande al más chico. */
function iconosDeLaPagina(html: string, base: string): string[] {
  const encontrados: Array<{ url: string; tam: number }> = [];
  for (const etiqueta of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = etiqueta.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? "";
    if (!/(apple-touch-icon|icon)/.test(rel) || /mask-icon/.test(rel)) continue;
    const href = etiqueta.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href || href.startsWith("data:")) continue;
    const tam = Number(etiqueta.match(/\bsizes\s*=\s*["'](\d+)x\d+/i)?.[1] ?? (rel.includes("apple") ? 180 : 32));
    try {
      encontrados.push({ url: new URL(href, base).toString(), tam });
    } catch {
      // href roto: se ignora.
    }
  }
  return encontrados.sort((a, b) => b.tam - a.tam).map((x) => x.url);
}

/**
 * Un `.ico` moderno guarda PNG dentro. Se toma el más grande; los que traen
 * mapas de bits viejos se ignoran.
 */
function pngDentroDeIco(bytes: Buffer): Buffer | null {
  if (bytes.length < 6 || bytes.readUInt16LE(0) !== 0 || bytes.readUInt16LE(2) !== 1) return null;
  let mejor: Buffer | null = null;
  let lado = 0;
  for (let n = 0; n < bytes.readUInt16LE(4); n++) {
    const e = 6 + n * 16;
    if (e + 16 > bytes.length) break;
    const ancho = bytes[e] || 256;
    const tam = bytes.readUInt32LE(e + 8);
    const desde = bytes.readUInt32LE(e + 12);
    const parte = bytes.subarray(desde, desde + tam);
    if (parte.subarray(0, 4).toString("hex") === "89504e47" && ancho > lado) {
      mejor = Buffer.from(parte);
      lado = ancho;
    }
  }
  return mejor;
}

async function aImagen(r: Response): Promise<Buffer | null> {
  // ⚠️ No se confía en el `content-type`: hay tiendas que sirven su logo como
  // `application/octet-stream`. Lo que decide es si se puede leer como imagen.
  if (/text\/html/.test(r.headers.get("content-type") ?? "")) return null;
  let bytes: Buffer = Buffer.from(await r.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_BYTES) return null;
  bytes = pngDentroDeIco(bytes) ?? bytes;
  try {
    const meta = await sharp(bytes, { density: 300 }).metadata();
    if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < MINIMO) return null;
    return await sharp(bytes, { density: 300 })
      .resize(LADO, LADO, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 88 })
      .toBuffer();
  } catch {
    return null;
  }
}

async function logoDe(dominio: string): Promise<{ imagen: Buffer; origen: string } | null> {
  const portada = `https://${dominio}/`;
  const pagina = await bajar(portada);
  const candidatos = pagina ? iconosDeLaPagina(await pagina.text(), pagina.url || portada) : [];
  candidatos.push(`https://${dominio}/apple-touch-icon.png`);
  for (const url of candidatos) {
    const r = await bajar(url);
    const imagen = r ? await aImagen(r) : null;
    if (imagen) return { imagen, origen: "sitio" };
  }
  const g = await bajar(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(dominio)}&sz=128`);
  const imagen = g ? await aImagen(g) : null;
  return imagen ? { imagen, origen: "google" } : null;
}

async function main() {
  const beneficios = JSON.parse(readFileSync(DATOS, "utf8")) as Beneficio[];
  mkdirSync(DESTINO, { recursive: true });
  const dominios = [...new Set(beneficios.map(dominioDeLogo).filter((d): d is string => d !== null))];
  const resultado = new Map<string, string>();
  const cuenta = { sitio: 0, google: 0, sin: 0, yaEstaba: 0 };
  let i = 0;
  async function trabajador() {
    while (i < dominios.length) {
      const dominio = dominios[i++];
      const archivo = join(DESTINO, `${dominio}.webp`);
      if (existsSync(archivo)) {
        resultado.set(dominio, `/beneficios/${dominio}.webp`);
        cuenta.yaEstaba++;
        continue;
      }
      const logo = await logoDe(dominio);
      if (!logo) {
        cuenta.sin++;
        continue;
      }
      writeFileSync(archivo, logo.imagen);
      resultado.set(dominio, `/beneficios/${dominio}.webp`);
      cuenta[logo.origen as "sitio" | "google"]++;
    }
  }
  await Promise.all(Array.from({ length: 8 }, trabajador));
  for (const b of beneficios) {
    const d = dominioDeLogo(b);
    b.logo = d ? resultado.get(d) ?? null : null;
  }
  writeFileSync(DATOS, `${JSON.stringify(beneficios, null, 1)}\n`);
  console.log(`${dominios.length} sitios:`, cuenta);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
