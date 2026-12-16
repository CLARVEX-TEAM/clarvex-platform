/**
 * Borrador local. No abre Retool, no toca las acciones del formulario ni publica.
 * pnpm exec tsx retool/acceso-siete/generar.ts [directorio de exportación clásica]
 */
import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { LETRAS, MARCA, POSICIONES, PUNTOS_DEL_SIETE, VISTA_PALABRA, diaDeMarca } from "../../lib/marca";

const src = "retool/acceso-siete";
const out = "tmp/siete/borrador";
fs.mkdirSync(out, { recursive: true });
const guardar = (nombre: string, contenido: Buffer | string) =>
  fs.writeFileSync(path.join(out, nombre), contenido);

function siete(dia: number) {
  const puntos = PUNTOS_DEL_SIETE.map(({ x, y }, i) =>
    `<circle cx="${x}" cy="${y}" r="26.5" fill="${i === dia ? MARCA.hoy : MARCA.blanco}"/>`
  ).join("");
  return `<rect width="256" height="256" rx="58" fill="${MARCA.tinta}"/><g transform="translate(35.84 35.84) scale(.72)">${puntos}</g>`;
}

function logo(dia: number, claro: boolean, organizacion = false) {
  const color = claro ? MARCA.tinta : MARCA.blanco;
  const palabra = LETRAS.map(({ d }, i) =>
    `<path fill-rule="evenodd" transform="translate(${POSICIONES[i]} 0)" fill="${i === dia ? MARCA.hoy : color}" d="${d}"/>`
  ).join("");
  const fondo = organizacion ? `<rect width="1200" height="300" rx="48" fill="${MARCA.tinta}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ${organizacion ? 300 : 240}">
    <title>Clarvex One</title>${fondo}
    <g transform="${organizacion ? "translate(48 42) scale(.90)" : "translate(0 0)"}">
      <g transform="translate(8 8) scale(.875)">${siete(dia)}</g>
      <svg x="263" y="70" width="680" height="100" viewBox="${VISTA_PALABRA}">${palabra}</svg>
      <text x="968" y="165" font-family="Arial, sans-serif" font-size="121" letter-spacing="-6" fill="${color}">One</text>
    </g>
  </svg>`;
}

// Los archivos de organización son estáticos. Sin acento de día para que no indiquen un sábado fijo.
const horizontal = logo(-1, false, true);
const png = (svg: string, width: number) =>
  Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng());
guardar("retool-logo-horizontal.svg", horizontal);
guardar("retool-logo-horizontal.png", png(horizontal, 1200));
const favicon = png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">${siete(-1)}</svg>`, 48);
const ico = Buffer.alloc(22);
ico.writeUInt16LE(1, 2);
ico.writeUInt16LE(1, 4);
ico[6] = ico[7] = 48;
ico.writeUInt16LE(1, 10);
ico.writeUInt16LE(32, 12);
ico.writeUInt32LE(favicon.length, 14);
ico.writeUInt32LE(22, 18);
guardar("retool-favicon.ico", Buffer.concat([ico, favicon]));

// La expresión de FormTitle se evalúa al abrir la página, nunca al generar el paquete.
const calcular = `(${diaDeMarca.toString()})()`;
const titulo = `<h3 class='siete-{{ ${calcular} }}'>Inicia sesión</h3>`;
guardar("FormTitle.html", titulo);
function reglas(claro: boolean) {
  return [-1, ...LETRAS.keys()].map(i => {
    const selector = i < 0 ? "" : `:has(.siete-${i})`;
    const svg = encodeURIComponent(logo(i, claro));
    return `._retool-LoginForm${selector} { --marca: url("data:image/svg+xml,${svg}"); }`;
  }).join("\n");
}
const css = fs.readFileSync(path.join(src, "acceso.css"), "utf8") +
  `\n${reglas(false)}\n@media (prefers-color-scheme: light) {\n${reglas(true)}\n}\n`;
guardar("Siete.css", css);
const demo = fs.readFileSync(path.join(src, "vista.html"), "utf8")
  .replace("/* ESTILOS */", () => css)
  .replace("/* DIA */", () => calcular)
  .replace("<!-- ORGANIZACION -->", horizontal);
guardar("Vista.html", demo);

if (process.argv[2]) {
  const original = path.resolve(process.argv[2]);
  const page = fs.readFileSync(path.join(original, "src/page1.rsx"), "utf8");
  const target = 'value="### Inicia sesión"';
  if (page.split(target).length !== 2 || !page.includes('id="FormTitle"') || !page.includes("/auth/login")) {
    throw new Error("La plantilla de origen cambió. Comprobar FormTitle y el acceso de respaldo.");
  }
  // Se conserva el resto de la exportación privada fuera de Git.
  const destino = "tmp/siete/plantilla-local";
  if (original === path.resolve(destino)) throw new Error("La exportación y el destino deben ser distintos.");
  fs.cpSync(original, destino, { recursive: true });
  fs.writeFileSync(path.join(destino, "src/page1.rsx"), page.replace(target, () => `value={${JSON.stringify(titulo)}}`));
  fs.writeFileSync(path.join(destino, "lib/$appStyles.css"), css);
}
