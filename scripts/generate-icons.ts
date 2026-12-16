import { ANCHO_PALABRA, LETRAS, LETRA_X, MARCA, POSICIONES, PUNTOS_DEL_SIETE, VISTA_PALABRA } from "../lib/marca";
import { Resvg } from "@resvg/resvg-js";
import fs from "fs";
import path from "path";

const publicDir = path.join(process.cwd(), "public");
/*
 * Todo sale de `lib/marca.ts`:
 *
 *   npx tsx scripts/generate-icons.ts [../clarvex-movil/android/app/src/main/res]
 *
 * Con la segunda ruta regenera también los íconos de la app de Android.
 */
const svg = (cuerpo: string, vista = "0 0 256 256") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vista}"><title>Clarvex</title>${cuerpo}</svg>`;
const fondo = (color: string, rx = 58) => `<rect width="256" height="256" rx="${rx}" fill="${color}"/>`;
/** La x centrada; `lado` es lo que mide dentro de 256. */
const equis = (color: string, lado: number) => {
  const k = lado / 102;
  return `<path fill="${color}" transform="translate(${(256 - 102 * k) / 2} ${(256 - 100 * k) / 2}) scale(${k})" d="${LETRA_X}"/>`;
};
const siete = (color: string, hoy: string, k: number) =>
  `<g transform="translate(${128 - 128 * k} ${128 - 128 * k}) scale(${k})">${PUNTOS_DEL_SIETE.map((p, i) => `<circle cx="${p.x}" cy="${p.y}" r="26.5" fill="${i === 6 ? hoy : color}"/>`).join("")}</g>`;
const letras = (color: string, hoy = -1) =>
  LETRAS.map((l, i) => `<path fill-rule="evenodd" transform="translate(${POSICIONES[i]} 0)" fill="${i === hoy ? MARCA.hoy : color}" d="${l.d}"/>`).join("");
const palabra = (color: string, hoy = -1) => svg(letras(color, hoy), VISTA_PALABRA);

const svgContent = svg(fondo(MARCA.hoy) + equis(MARCA.blanco, 160));
const svgSquare = svg(fondo(MARCA.hoy, 0) + equis(MARCA.blanco, 146));
const iconoOne = svg(fondo(MARCA.tinta) + siete(MARCA.blanco, MARCA.hoy, 0.72));

function render(svg: string, size: number): Buffer {
  const resvg = new Resvg(svg, { fitTo: { mode: "width", value: size } });
  return Buffer.from(resvg.render().asPng());
}

function makeIco(images: { size: number; data: Buffer }[]): Buffer {
  const n = images.length;
  let dataOffset = 6 + n * 16;
  const entries: Buffer[] = [];

  for (const img of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(img.size >= 256 ? 0 : img.size, 0);
    entry.writeUInt8(img.size >= 256 ? 0 : img.size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(img.data.length, 8);
    entry.writeUInt32LE(dataOffset, 12);
    entries.push(entry);
    dataOffset += img.data.length;
  }

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(n, 4);

  return Buffer.concat([header, ...entries, ...images.map((img) => img.data)]);
}

function out(name: string, data: Buffer, subdir?: string) {
  const dir = subdir ? path.join(publicDir, subdir) : publicDir;
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, name);
  fs.writeFileSync(dest, data);
  console.log(`  ✓  ${path.relative(process.cwd(), dest)}`);
}

console.log("Generating Clarvex Team icons...\n");

// Standard PNGs (rounded corners)
out("favicon-16x16.png", render(svgContent, 16));
out("favicon-32x32.png", render(svgContent, 32));
out("icon-192.png", render(svgContent, 192));
out("icon-512.png", render(svgContent, 512));
out("icon-master-1024.png", render(svgContent, 1024), "branding");

// Square variants (no rounded corners)
out("apple-touch-icon.png", render(svgSquare, 180));
out("maskable-icon-512.png", render(svgSquare, 512));

// Multi-size favicon.ico (16 + 32, PNG-within-ICO)
const ico = makeIco([
  { size: 16, data: render(svgContent, 16) },
  { size: 32, data: render(svgContent, 32) },
]);
out("favicon.ico", ico);

// Símbolo de las notificaciones: Android solo mira la transparencia.
out("badge-72.png", render(svg(equis("#FFFFFF", 208)), 96));

// Juego de la marca, para lo que vive fuera del repositorio (Retool, Entra, Slack).
const texto = (nombre: string, contenido: string) => {
  fs.mkdirSync(path.join(publicDir, "branding"), { recursive: true });
  fs.writeFileSync(path.join(publicDir, "branding", nombre), contenido);
};
fs.writeFileSync(path.join(publicDir, "icon.svg"), svgContent);
for (const [nombre, contenido, ancho] of [
  ["clarvex", palabra(MARCA.tinta, 6), 1200],
  ["clarvex-claro", palabra(MARCA.blanco, 6), 1200],
  ["clarvex-one-icono", iconoOne, 1024],
  ["clarvex-app-icono", svgContent, 1024]
] as const) {
  texto(`${nombre}.svg`, contenido);
  if (nombre !== "clarvex") out(`${nombre}.png`, render(contenido, ancho), "branding");
}
// En 4:1, que es como lo colocan las imágenes del bot.
const margen = (ANCHO_PALABRA / 4 - 104) / 2;
out("clarvex.png", render(svg(letras(MARCA.tinta, 6), `0 ${-2 - margen} ${ANCHO_PALABRA} ${ANCHO_PALABRA / 4}`), 1280), "branding");

// Inicio de sesión de Microsoft.
out("logo-240x240.png", render(svgSquare, 240), "branding/entra");
out("favicon-32x32.png", render(svgSquare, 32), "branding/entra");
out("favicon-16x16.png", render(svgSquare, 16), "branding/entra");
const k = 22 / 104;
out("banner-280x60.png", render(svg(`<rect width="280" height="60" fill="#FFFFFF"/><g transform="translate(${140 - (ANCHO_PALABRA * k) / 2} 19) scale(${k})">${letras(MARCA.tinta, 6)}</g>`, "0 0 280 60"), 280), "branding/entra");

// App de Android.
const android = process.argv[2];
if (android) {
  const guardar = (carpeta: string, nombre: string, datos: Buffer) => {
    const destino = path.join(android, carpeta, nombre);
    if (fs.existsSync(destino)) fs.writeFileSync(destino, datos);
  };
  const redondo = svg(`<circle cx="128" cy="128" r="128" fill="${MARCA.hoy}"/>` + equis(MARCA.blanco, 140));
  for (const [d, e] of [["ldpi", 0.75], ["mdpi", 1], ["hdpi", 1.5], ["xhdpi", 2], ["xxhdpi", 3], ["xxxhdpi", 4]] as const) {
    guardar(`mipmap-${d}`, "ic_launcher.png", render(svgContent, 48 * e));
    guardar(`mipmap-${d}`, "ic_launcher_round.png", render(redondo, 48 * e));
    // El adaptable ya lleva su margen en el XML: aquí el lienzo es lo que se ve.
    guardar(`mipmap-${d}`, "ic_launcher_foreground.png", render(svg(equis(MARCA.blanco, 146)), 108 * e));
    guardar(`mipmap-${d}`, "ic_launcher_background.png", render(svg(fondo(MARCA.hoy, 0)), 108 * e));
    guardar(`drawable-${d}`, "ic_stat_clarvex.png", render(svg(equis("#FFFFFF", 208)), 24 * e));
  }
  // Portada: la palabra centrada, en el mismo tamaño que ya tenía cada archivo.
  for (const carpeta of fs.readdirSync(android)) {
    const destino = path.join(android, carpeta, "splash.png");
    if (!fs.existsSync(destino)) continue;
    const cabecera = fs.readFileSync(destino);
    const [w, h] = [cabecera.readUInt32BE(16), cabecera.readUInt32BE(20)];
    const noche = carpeta.includes("night");
    const a = Math.min(w, h) * 0.56, e = a / ANCHO_PALABRA;
    fs.writeFileSync(destino, render(svg(`<rect width="${w}" height="${h}" fill="${noche ? MARCA.tinta : "#F7F5F0"}"/><g transform="translate(${(w - a) / 2} ${h / 2 - 50 * e}) scale(${e})">${letras(noche ? MARCA.blanco : MARCA.tinta, 6)}</g>`, `0 0 ${w} ${h}`), w));
  }
  console.log(`  ✓  Android: ${android}`);
}

console.log("\nDone.");
