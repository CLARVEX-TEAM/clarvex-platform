import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { ROLE_PLAY, marcaDeTienda, marcadosValidos, nivelRolePlay, puntajeRolePlay, type Modalidad } from "@/lib/role-play";

/**
 * El role play lleno, en PDF, con la cara del formato en papel que la tienda ya
 * usaba: marca arriba, «ROLE PLAY», puntaje con su punto de color, nombre y
 * fecha sobre línea, casillas Actuado / Con Cliente, las cinco etapas con su
 * casilla a la derecha y la estrella en las conductas clave, las tres preguntas
 * y las dos firmas.
 *
 * Una página por role play: varios salen en un solo archivo, igual que el
 * ejemplo de San Agustín, que juntaba a cuatro personas.
 *
 * ⚠️ Las fuentes son las estándar del PDF (Helvetica), que solo saben escribir
 * Latin-1. Acentos, eñes y «¿» caben; comillas tipográficas o emojis no, y
 * `pdf-lib` LANZA al encontrarlos. Por eso todo texto escrito por una persona
 * pasa por `latin1()` antes de dibujarse.
 */

export type RolePlayParaPdf = {
  tienda: string;
  evaluado: { nombre: string; esAsesor: boolean };
  evaluador: { nombre: string };
  /** YYYY-MM-DD */
  fecha: string;
  modalidad: Modalidad;
  marcados: string[];
  queHizoBien: string | null;
  queDejo: string | null;
  comoMejorar: string | null;
  /** PNG en `data:image/png;base64,…`, o null si no firmó. */
  firmaEvaluador: string | null;
  firmaEvaluado: string | null;
};

const CARTA = { ancho: 612, alto: 792 };
const AZUL_SECCION = rgb(0.12, 0.31, 0.6);
const AZUL_PUNTAJE = rgb(0.36, 0.61, 0.84);
const TINTA = rgb(0.1, 0.1, 0.1);
const GRIS = rgb(0.35, 0.35, 0.35);
const NIVEL: Record<string, RGB> = {
  rojo: rgb(0.91, 0.13, 0.16),
  naranja: rgb(0.96, 0.71, 0.44),
  verde: rgb(0.22, 0.66, 0.36)
};
const ESTRELLA = rgb(0.98, 0.8, 0.12);

const REEMPLAZOS: Record<string, string> = {
  "‘": "'", "’": "'", "“": "\"", "”": "\"", "–": "-", "—": "-", "…": "...", " ": " "
};

/** Deja el texto en lo que Helvetica sabe escribir. Ver el comentario de arriba. */
export function latin1(texto: string): string {
  return texto
    .replace(/[‘’“”–—… ]/g, (c) => REEMPLAZOS[c] ?? "")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF]/g, "");
}

/** dd/mm/aaaa, como en el papel. */
function fechaCorta(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return a && m && d ? `${d}/${m}/${a}` : iso;
}

function partirEnLineas(texto: string, fuente: PDFFont, tamano: number, ancho: number): string[] {
  const lineas: string[] = [];
  for (const parrafo of latin1(texto).split(/\r?\n/)) {
    let actual = "";
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (fuente.widthOfTextAtSize(prueba, tamano) <= ancho || !actual) actual = prueba;
      else {
        lineas.push(actual);
        actual = palabra;
      }
    }
    if (actual) lineas.push(actual);
  }
  return lineas;
}

function centrado(page: PDFPage, texto: string, centro: number, y: number, fuente: PDFFont, tamano: number, color = TINTA) {
  const limpio = latin1(texto);
  page.drawText(limpio, { x: centro - fuente.widthOfTextAtSize(limpio, tamano) / 2, y, size: tamano, font: fuente, color });
}

function casilla(page: PDFPage, x: number, y: number, marcada: boolean, lado = 11) {
  page.drawRectangle({ x, y, width: lado, height: lado, borderColor: TINTA, borderWidth: 0.9 });
  if (marcada) {
    const m = 2.4;
    page.drawLine({ start: { x: x + m, y: y + m }, end: { x: x + lado - m, y: y + lado - m }, thickness: 1, color: TINTA });
    page.drawLine({ start: { x: x + m, y: y + lado - m }, end: { x: x + lado - m, y: y + m }, thickness: 1, color: TINTA });
  }
}

/** Estrella de cinco picos dibujada: Helvetica no tiene «★». */
function estrella(page: PDFPage, cx: number, cy: number, r: number) {
  const puntos: string[] = [];
  for (let i = 0; i < 10; i++) {
    const radio = i % 2 === 0 ? r : r * 0.45;
    const angulo = -Math.PI / 2 + (i * Math.PI) / 5;
    puntos.push(`${(radio * Math.cos(angulo)).toFixed(2)} ${(radio * Math.sin(angulo)).toFixed(2)}`);
  }
  page.drawSvgPath(`M ${puntos.join(" L ")} Z`, { x: cx, y: cy, color: ESTRELLA });
}

/** La bandera de la marca: mitad marino y mitad roja, con filo blanco. */
function bandera(page: PDFPage, x: number, y: number) {
  const marino = rgb(0.0, 0.11, 0.34);
  const rojo = rgb(0.8, 0.05, 0.18);
  page.drawRectangle({ x, y, width: 60, height: 30, color: rgb(1, 1, 1), borderColor: rgb(0.82, 0.84, 0.88), borderWidth: 0.6 });
  page.drawRectangle({ x: x + 3, y: y + 3, width: 26, height: 24, color: marino });
  page.drawRectangle({ x: x + 31, y: y + 3, width: 26, height: 24, color: rojo });
}

async function firma(pdf: PDFDocument, page: PDFPage, dataUrl: string | null, centro: number, yLinea: number) {
  if (!dataUrl) return;
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
  try {
    const imagen = await pdf.embedPng(Buffer.from(base64, "base64"));
    const escala = Math.min(170 / imagen.width, 46 / imagen.height);
    const ancho = imagen.width * escala;
    const alto = imagen.height * escala;
    page.drawImage(imagen, { x: centro - ancho / 2, y: yLinea + 2, width: ancho, height: alto });
  } catch {
    // Una firma que no se puede leer no detiene el documento: queda la línea en blanco.
  }
}

async function pagina(pdf: PDFDocument, fuentes: { normal: PDFFont; negrita: PDFFont }, rp: RolePlayParaPdf) {
  const page = pdf.addPage([CARTA.ancho, CARTA.alto]);
  const { normal, negrita } = fuentes;
  const marca = marcaDeTienda(rp.tienda);
  const marcados = new Set(marcadosValidos(rp.marcados));
  const puntaje = puntajeRolePlay(marcados);

  // Encabezado.
  if (marca.bandera) bandera(page, 72, 704);
  centrado(page, marca.nombre, marca.bandera ? 102 : 110, marca.bandera ? 692 : 700, negrita, 9);
  centrado(page, "ROLE PLAY", 306, 698, negrita, 14);
  page.drawText("PUNTAJE:", { x: 498, y: 718, size: 9, font: negrita, color: TINTA });
  centrado(page, `${puntaje}%`, 520, 691, negrita, 15, AZUL_PUNTAJE);
  page.drawCircle({ x: 566, y: 696, size: 8, color: NIVEL[nivelRolePlay(puntaje)] });

  // Nombre, fecha y modalidad.
  const etiqueta = rp.evaluado.esAsesor ? "Nombre del Asesor:" : "Nombre del colaborador:";
  page.drawText(etiqueta, { x: 172 - negrita.widthOfTextAtSize(etiqueta, 10), y: 664, size: 10, font: negrita, color: TINTA });
  page.drawText("Fecha:", { x: 172 - negrita.widthOfTextAtSize("Fecha:", 10), y: 648, size: 10, font: negrita, color: TINTA });
  page.drawLine({ start: { x: 186, y: 660 }, end: { x: 410, y: 660 }, thickness: 0.8, color: TINTA });
  page.drawLine({ start: { x: 186, y: 644 }, end: { x: 410, y: 644 }, thickness: 0.8, color: TINTA });
  centrado(page, rp.evaluado.nombre.toUpperCase(), 298, 663, normal, 8.5);
  centrado(page, fechaCorta(rp.fecha), 298, 647, normal, 8.5);
  casilla(page, 428, 659, rp.modalidad === "ACTUADO", 13);
  page.drawText("Actuado", { x: 450, y: 662, size: 9.5, font: normal, color: TINTA });
  casilla(page, 604 - 100, 659, rp.modalidad === "CON_CLIENTE", 13);
  page.drawText("Con Cliente", { x: 524, y: 662, size: 9.5, font: normal, color: TINTA });

  // Las cinco etapas.
  let y = 624;
  const xTexto = 62;
  const xCasilla = 553;
  for (const seccion of ROLE_PLAY) {
    page.drawText(latin1(seccion.titulo), { x: seccion.id === "prechequeo" ? 40 : 46, y, size: 9.5, font: negrita, color: AZUL_SECCION });
    y -= 14;
    for (const item of seccion.items) {
      const lineas = partirEnLineas(item.texto, normal, 9, xCasilla - xTexto - 14);
      if (item.clave) estrella(page, xTexto - 11, y + 3.2, 6);
      lineas.forEach((linea, i) => page.drawText(linea, { x: seccion.id === "prechequeo" ? 40 : xTexto, y: y - i * 11, size: 9, font: normal, color: TINTA }));
      casilla(page, xCasilla, y - 2, marcados.has(item.id), 12);
      y -= Math.max(1, lineas.length) * 11 + 6;
    }
    y -= 2;
  }

  // Las tres preguntas: la respuesta va centrada debajo, como en el papel.
  const preguntas: Array<[string, string | null]> = [
    ["¿Qué hizo bien?", rp.queHizoBien],
    ["¿Qué dejó de hacer?", rp.queDejo],
    ["¿Cómo mejorar lo que se dejó de hacer?", rp.comoMejorar]
  ];
  for (const [pregunta, respuesta] of preguntas) {
    page.drawText(latin1(pregunta), { x: xTexto, y, size: 9.5, font: normal, color: TINTA });
    y -= 13;
    const lineas = respuesta ? partirEnLineas(respuesta, normal, 9, 420).slice(0, 3) : [];
    lineas.forEach((linea) => {
      centrado(page, linea, 330, y, normal, 9);
      y -= 11;
    });
    y -= lineas.length === 0 ? 8 : 4;
  }

  // Firmas.
  const yLinea = Math.min(y - 46, 110);
  const izq = 180;
  const der = 452;
  page.drawLine({ start: { x: 80, y: yLinea }, end: { x: 290, y: yLinea }, thickness: 0.8, color: TINTA });
  page.drawLine({ start: { x: 340, y: yLinea }, end: { x: 564, y: yLinea }, thickness: 0.8, color: TINTA });
  await firma(pdf, page, rp.firmaEvaluador, izq, yLinea);
  await firma(pdf, page, rp.firmaEvaluado, der, yLinea);
  centrado(page, rp.evaluador.nombre, izq, yLinea - 10, normal, 7.5, GRIS);
  centrado(page, rp.evaluado.nombre, der, yLinea - 10, normal, 7.5, GRIS);
  page.drawText("Nombre y firma de Gerente o Subgerente", { x: 80, y: yLinea - 20, size: 7, font: normal, color: TINTA });
  const etiquetaFirma = rp.evaluado.esAsesor ? "Nombre y firma del asesor" : "Nombre y firma del colaborador";
  centrado(page, etiquetaFirma, der, yLinea - 20, normal, 7);
}

/** Uno o varios role plays en un solo PDF, una página cada uno. */
export async function rolePlaysPdf(lista: RolePlayParaPdf[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Role play");
  const fuentes = {
    normal: await pdf.embedFont(StandardFonts.Helvetica),
    negrita: await pdf.embedFont(StandardFonts.HelveticaBold)
  };
  for (const rp of lista) await pagina(pdf, fuentes, rp);
  return pdf.save();
}
