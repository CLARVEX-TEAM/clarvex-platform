/**
 * Convierte el Excel de cupones y convenios de BenefitHub (Grupo AXO) en
 * `lib/beneficios-datos.json`, que es lo que lee la pantalla Beneficios.
 *
 *   node --import tsx scripts/importar-beneficios.ts <Cupones_y_Convenios_BenefitHub_AXO.xlsx>
 *   node --import tsx scripts/logos-beneficios.ts      (después: pone los logos)
 *
 * El Excel lo arma gerencia desde el portal de Axo. Se leen dos pestañas:
 * «Exclusivos Grupo AXO» y «Con Código o Convenio». Las de monedero electrónico
 * (cashback) no entran: solo funcionan entrando desde BenefitHub.
 *
 * ⚠️ El JSON lleva los códigos de cupón. Por eso NO se importa desde ninguna
 * pantalla: lo sirve `/api/beneficios` y solo con sesión de una tienda real.
 * Metido en un componente de cliente acabaría en un chunk público.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import type { Beneficio } from "../lib/beneficios";
import { beneficioEnEspanol, fechaDeVigencia } from "../lib/beneficios";

const PORTAL = "https://axocompensation.benefithub.com/app/vendor/";

function texto(valor: ExcelJS.CellValue): string {
  if (valor == null) return "";
  if (typeof valor === "object") {
    if ("hyperlink" in valor && typeof valor.hyperlink === "string") return valor.hyperlink;
    if ("text" in valor) return String((valor as { text: unknown }).text ?? "");
    if ("richText" in valor) return valor.richText.map((t) => t.text).join("");
    if ("result" in valor) return String(valor.result ?? "");
  }
  return String(valor).trim();
}

function enlace(valor: ExcelJS.CellValue): string | null {
  const t = texto(valor);
  return /^https?:\/\//.test(t) ? t : null;
}

function idDelPortal(url: string | null): string | null {
  if (!url?.startsWith(PORTAL)) return null;
  const id = url.slice(PORTAL.length).split(/[/?#]/)[0];
  return /^[a-z0-9]+$/i.test(id) ? id : null;
}

function filas(hoja: ExcelJS.Worksheet): Record<string, ExcelJS.CellValue>[] {
  const encabezados: string[] = [];
  hoja.getRow(1).eachCell({ includeEmpty: true }, (celda, n) => {
    encabezados[n] = texto(celda.value);
  });
  const salida: Record<string, ExcelJS.CellValue>[] = [];
  hoja.eachRow((fila, n) => {
    if (n === 1) return;
    const registro: Record<string, ExcelJS.CellValue> = {};
    fila.eachCell({ includeEmpty: true }, (celda, c) => {
      if (encabezados[c]) registro[encabezados[c]] = celda.value;
    });
    if (texto(registro["Marca / Comercio"])) salida.push(registro);
  });
  return salida;
}

function categorias(valor: ExcelJS.CellValue): string[] {
  return texto(valor)
    .split(",")
    .map((c) => c.trim())
    .filter((c) => c && c !== "Moda (Grupo AXO)");
}

async function main() {
  const archivo = process.argv[2];
  if (!archivo) throw new Error("Falta la ruta del Excel.");
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.readFile(archivo);

  const exclusivos = libro.getWorksheet("Exclusivos Grupo AXO");
  const conCodigo = libro.getWorksheet("Con Código o Convenio");
  if (!exclusivos || !conCodigo) throw new Error("El Excel no trae las pestañas esperadas.");

  const vistos = new Set<string>();
  const beneficios: Beneficio[] = [];
  const agregar = (b: Beneficio | null) => {
    if (!b || vistos.has(b.id)) return;
    vistos.add(b.id);
    beneficios.push(b);
  };

  for (const r of filas(exclusivos)) {
    const portal = enlace(r["Link Portal BenefitHub"]);
    const id = idDelPortal(portal);
    if (!id || !portal) continue;
    const codigo = texto(r["Código o Requisito"]);
    agregar({
      id,
      marca: texto(r["Marca / Comercio"]),
      tipo: texto(r["Tipo"]) === "Descuento Empleado" ? "EMPLEADO_AXO" : "CONVENIO_AXO",
      categorias: categorias(r["Categoría"]),
      beneficio: beneficioEnEspanol(texto(r["Beneficio / Descuento"])),
      codigo: /credencial|recibo/i.test(codigo) ? null : codigo || null,
      requisito: /credencial|recibo/i.test(codigo) ? "Credencial o recibo de Axo" : null,
      comoUsar: texto(r["Cómo aplicar y Restricciones"]),
      sitio: enlace(r["Link Sitio / Promoción"]),
      cupon: null,
      portal,
      vence: fechaDeVigencia(texto(r["Vigencia"]))
    });
  }

  for (const r of filas(conCodigo)) {
    const portal = enlace(r["Link Portal BenefitHub"]);
    const id = idDelPortal(portal);
    if (!id || !portal) continue;
    agregar({
      id,
      marca: texto(r["Marca / Comercio"]),
      tipo: /convenios axo/i.test(texto(r["Secciones"])) ? "CONVENIO_AXO" : "CODIGO",
      categorias: categorias(r["Categoría"]),
      beneficio: beneficioEnEspanol(texto(r["Beneficio / Descuento"])),
      codigo: texto(r["Código / Convenio"]) || null,
      requisito: null,
      comoUsar: texto(r["Pasos e Importante"]),
      sitio: enlace(r["Link Sitio / Promoción"]),
      cupon: enlace(r["Link Cupón / Sucursales"]),
      portal,
      vence: fechaDeVigencia(texto(r["Vigencia"]))
    });
  }

  const destino = join(__dirname, "..", "lib", "beneficios-datos.json");
  writeFileSync(destino, `${JSON.stringify(beneficios, null, 1)}\n`);
  console.log(`${beneficios.length} beneficios escritos en ${destino}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
