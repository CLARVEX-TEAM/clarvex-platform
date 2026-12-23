/**
 * Borrador local. No abre Retool, no toca las acciones del formulario ni publica.
 * pnpm exec tsx retool/acceso-siete/generar.ts [directorio de exportación clásica]
 */
import { fiestasDecembrinas } from "../../lib/navidad";
import { abrir, cerrar, adaptarPagina, adaptarPosiciones } from "./plantilla";
import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { LETRAS, MARCA, POSICIONES, PUNTOS_DEL_SIETE, VISTA_PALABRA, diaDeMarca } from "../../lib/marca";

const src = "retool/acceso-siete";
const out = "tmp/siete/borrador";
fs.mkdirSync(out, { recursive: true });
const guardar = (nombre: string, contenido: Buffer | string) =>
  fs.writeFileSync(path.join(out, nombre), contenido);

function puntosDelDia(dia: number) {
  return PUNTOS_DEL_SIETE.map(({ x, y }, i) =>
    `<circle cx="${x}" cy="${y}" r="26.5" fill="${i === dia ? MARCA.hoy : MARCA.blanco}"/>`
  ).join("");
}

function siete(dia: number) {
  const puntos = puntosDelDia(dia);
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
const fiestas = `(${fiestasDecembrinas.toString()})()`;
const titulo = `<h3 class='siete-{{ ${calcular} }} {{ ${fiestas} ? "noche-tienda" : "" }} {{ accesoCorreo.value ? "correo-abierto" : "bienvenida" }}'>¡Qué gusto verte!</h3><p>Elige cómo entrar a Clarvex One.</p>`;
guardar("FormTitle.html", titulo);
const tienda = fs.readFileSync(path.join(src, "tienda.svg"), "utf8");
const fondo = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
const dias = [-1, ...LETRAS.keys()];

// El punto del letrero cambia sin repetir el escaparate navideño siete veces.
function puntoDelLetrero(i: number) {
  const punto = PUNTOS_DEL_SIETE[i];
  if (!punto) return "none";
  return fondo(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 590 246"><circle cx="${356 + punto.x * .055}" cy="${152.5 + punto.y * .055}" r="1.5" fill="${MARCA.hoy}"/></svg>`);
}

function reglas(claro: boolean) {
  return dias.map(i => {
    const selector = i < 0 ? "" : `:has(.siete-${i})`;
    const ilustracion = tienda.replace("<!-- SIETE -->",
      `<g transform="translate(356 152.5) scale(.055)" stroke="none">${puntosDelDia(i)}</g>`);
    const arte = claro ? `--tienda: ${fondo(ilustracion)}; --punto: ${puntoDelLetrero(i)};` : "";
    const variable = claro ? "--marca-clara" : "--marca-oscura";
    return `._retool-LoginForm${selector} { ${variable}: ${fondo(logo(i, claro))}; ${arte} }`;
  }).join("\n");
}
const navidad = (nombre: string) => fondo(fs.readFileSync("public/branding/" + nombre + "-navidad.svg", "utf8"));
const css = fs.readFileSync(path.join(src, "acceso.css"), "utf8")
  .replace("/* ESCAPARATE */", () => navidad("tienda"))
  .replace("/* CIELO */", () => navidad("cielo")) +
  `\n${reglas(true)}\n${reglas(false)}\n`;
guardar("Siete.css", css);
const demo = fs.readFileSync(path.join(src, "vista.html"), "utf8")
  .replace("/* ESTILOS */", () => css)
  .replace("/* FIESTAS */", () => fiestas)
  .replace("/* DIA */", () => calcular)
  .replace("<!-- TITULO -->", () => titulo.replace(/class='[^']*'/, 'class="bienvenida"'))
  .replaceAll("{{ abrir }}", abrir)
  .replaceAll("{{ cerrar }}", cerrar);
guardar("Vista.html", demo);

if (process.argv[2]) {
  const original = path.resolve(process.argv[2]);
  const destino = path.resolve("tmp/siete/plantilla-local");
  const rsx = "src/page1.rsx";
  const posiciones = ".positions/.page1.positions.json";
  const pagina = adaptarPagina(fs.readFileSync(path.join(original, rsx), "utf8"), titulo);
  const orden = adaptarPosiciones(fs.readFileSync(path.join(original, posiciones), "utf8"));
  if (original === destino || original.startsWith(destino + path.sep) || destino.startsWith(original + path.sep)) {
    throw new Error("La exportación y el destino deben estar separados.");
  }
  fs.cpSync(original, destino, { recursive: true });
  fs.writeFileSync(path.join(destino, rsx), pagina);
  fs.writeFileSync(path.join(destino, posiciones), orden);
  fs.writeFileSync(path.join(destino, "lib/$appStyles.css"), css);
}
