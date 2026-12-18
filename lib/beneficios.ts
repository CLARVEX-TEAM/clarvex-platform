/**
 * Beneficios de BenefitHub para el equipo de Axo, vistos desde Clarvex.
 *
 * BenefitHub es el club de descuentos que Axo ya da a su gente. Clarvex no lo
 * sustituye: lo acerca. Enseña lo que de verdad le sirve al equipo de tienda y
 * cada tarjeta lleva al convenio exacto en el portal de Axo.
 *
 * Los datos salen de `lib/beneficios-datos.json`, que genera
 * `scripts/importar-beneficios.ts` a partir del Excel que exporta gerencia.
 * Sin Prisma a propósito, para poder probarlo.
 *
 * ⚠️ **Solo para gente de Axo.** Las tiendas reales hoy son todas de Grupo
 * Axo (Tommy Hilfiger y GUESS), así que basta con dejar fuera la demo. El día
 * que entre una tienda de otra empresa, `TIENDAS_SIN_BENEFITHUB` tiene que
 * crecer: su gente no tiene cuenta de BenefitHub y los convenios no le aplican.
 */

import { DEMO_STORE_ID } from "@/lib/demo";

export type TipoBeneficio = "EMPLEADO_AXO" | "CONVENIO_AXO" | "CODIGO";

export type Beneficio = {
  /** El id del convenio en el portal (`/app/vendor/<id>`). */
  id: string;
  marca: string;
  tipo: TipoBeneficio;
  categorias: string[];
  beneficio: string;
  /** Código de cupón o número de convenio, tal como lo da BenefitHub. */
  codigo: string | null;
  /** Lo que se presenta en lugar de código (la credencial de Axo). */
  requisito: string | null;
  comoUsar: string;
  sitio: string | null;
  cupon: string | null;
  portal: string;
  /** Último día de vigencia (`YYYY-MM-DD`), o null si no tiene. */
  vence: string | null;
  /** Logo de la marca en `public/beneficios/`, lo pone `scripts/logos-beneficios.ts`. */
  logo?: string | null;
};

export const PORTAL_BENEFITHUB = "https://axocompensation.benefithub.com/app/discounts/home";

/** Tiendas cuya gente no es de Axo y por tanto no tiene BenefitHub. */
export const TIENDAS_SIN_BENEFITHUB = new Set([DEMO_STORE_ID]);

export function puedeVerBeneficios(sesion: { storeId: string; demo?: boolean; checklistOnly?: boolean }): boolean {
  // El celular kiosko es de la tienda, no de una persona: no tiene cuenta propia.
  return !sesion.demo && !sesion.checklistOnly && !TIENDAS_SIN_BENEFITHUB.has(sesion.storeId);
}

/**
 * Los que van arriba: cadenas con presencia en Monterrey o que se usan en
 * línea, elegidas para el equipo de tienda. El orden es el de la pantalla.
 *
 * ⚠️ Van por id del portal, no por nombre: el Excel se vuelve a exportar y un
 * nombre puede cambiar de acento o de mayúsculas.
 */
export const DESTACADOS: Record<string, string> = {
  dlwvq2rgcwlnk5v9: "Hay un Devlyn dentro de Plaza Fiesta San Agustín",
  qf6z1d6vk9ykp65c6z7: "Para comer",
  "6p7v1ntlt155484cz": "Café",
  "08wkg314p0vzb8mkz": "Café",
  "9mzbvblhywpdynpdmf": "Estudios clínicos",
  plck2jbrgl48b5g0cx4: "Estudios clínicos",
  r5lqjy213m8gpz3v7: "Laboratorio regio",
  "557gwqw4kfqpzcc5q": "Consulta médica en línea",
  "76ljg7z93rsz001w": "Psicología en línea",
  "91tz09xn3tpktv9w7j": "Gimnasio",
  k24hg9nlfxhnb511p: "Gimnasio",
  pch03gs8mgwzry4p: "Cursos del Tec",
  "0mk48qjfnhkgwbjcxchk": "Universidad en Monterrey",
  "88tr21dhlq3c5kc7cfdw": "Celulares y electrónica",
  yywc7wvb7tcp3n51d7: "Membresía",
  "9mpqm2h9zrcb1q2czt": "Membresía",
  "6gzn9jbgnpgt96jfz": "Datos para viajar"
};

/** «12/31/2026 (13 días)» → «2026-12-31». El Excel usa el formato de EUA. */
export function fechaDeVigencia(valor: string): string | null {
  const m = valor.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return null;
  const [, mes, dia, anio] = m;
  return `${anio}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}`;
}

/**
 * Algunos convenios llegan en inglés desde el portal («up to 12% off»). Se
 * traducen solo esas dos formas; el resto se deja tal cual lo escribió el
 * comercio.
 */
export function beneficioEnEspanol(valor: string): string {
  const limpio = valor.replace(/\s+/g, " ").trim();
  const hasta = limpio.match(/^up to (\d+(?:\.\d+)?)% off$/i);
  if (hasta) return `Hasta ${hasta[1]}% de descuento`;
  const fijo = limpio.match(/^(\d+(?:\.\d+)?)% off$/i);
  if (fijo) return `${fijo[1]}% de descuento`;
  return limpio;
}

/**
 * Sitios que no son de la marca: acortadores, redes de afiliados, anuncios y el
 * propio portal. Su ícono es el del intermediario, no el de la marca.
 */
const SIN_LOGO = /(^|\.)(benefithub\.com|bit\.ly|doubleclick\.net|sharepoint\.com|google\.com|forms\.gle|wa\.me|awin1\.com|tradedoubler\.com|tidd\.ly|goo\.su|ikhnaie\.me|prf\.hn|linksynergy\.com|webgains\.com|admitad\.com|rakuten\.com)$/;

/**
 * El sitio de la marca cuando el Excel no lo trae (enlaza al PDF del portal o a
 * un acortador) o cuando el suyo no publica ícono. Por id del portal.
 */
const SITIO_DE_LA_MARCA: Record<string, string> = {
  vkzr5j6qn0f5w3: "grupoaxo.com",
  bb9f7x9lz5bnmmttw: "grupoaxo.com",
  "63l3c4chcwc1cpv": "grupoaxo.com",
  dlwvq2rgcwlnk5v9: "devlyn.com.mx",
  ccdgsyzb2wg6yqs: "devlyn.com.mx",
  plck2jbrgl48b5g0cx4: "chopo.com.mx",
  gd8n1z164hljnlg9f: "chopo.com.mx",
  "91tz09xn3tpktv9w7j": "sportcity.com.mx",
  "6gzn9jbgnpgt96jfz": "esimo.io"
};

/** Marcas cuyo ícono no se reconoce sin el nombre (Sushi Itto es un círculo rojo). */
const ICONO_IRRECONOCIBLE = new Set(["sushi-itto.com.mx"]);

/** El dominio del que se saca el logo de la marca, o null si no hay uno propio. */
export function dominioDeLogo(b: Pick<Beneficio, "sitio"> & { id?: string }): string | null {
  if (b.id && SITIO_DE_LA_MARCA[b.id]) return SITIO_DE_LA_MARCA[b.id];
  if (!b.sitio) return null;
  try {
    const dominio = new URL(b.sitio).hostname.toLowerCase().replace(/^www\./, "");
    return SIN_LOGO.test(dominio) || ICONO_IRRECONOCIBLE.has(dominio) || !/^[a-z0-9.-]+$/.test(dominio) ? null : dominio;
  } catch {
    return null;
  }
}

/** Vigente el día `hoy` (`YYYY-MM-DD`): el último día todavía cuenta. */
export function estaVigente(b: Pick<Beneficio, "vence">, hoy: string): boolean {
  return !b.vence || b.vence >= hoy;
}

/** Días que le quedan, contando hoy como 0. Null si no vence. */
export function diasParaVencer(b: Pick<Beneficio, "vence">, hoy: string): number | null {
  if (!b.vence) return null;
  return Math.round((Date.parse(`${b.vence}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86_400_000);
}

export type Catalogo = {
  axo: Beneficio[];
  destacados: Array<Beneficio & { motivo: string }>;
  resto: Beneficio[];
  categorias: string[];
};

/**
 * Lo que enseña la pantalla, ya sin vencidos.
 *
 * El descuento de empleado Axo va aparte y primero: es el más grande (50 %) y
 * el que menos se usa. Un destacado no se repite abajo.
 */
export function armarCatalogo(todos: Beneficio[], hoy: string): Catalogo {
  const vigentes = todos.filter((b) => estaVigente(b, hoy));
  const axo = vigentes.filter((b) => b.tipo === "EMPLEADO_AXO");
  const porId = new Map(vigentes.map((b) => [b.id, b]));
  const destacados = Object.entries(DESTACADOS)
    .map(([id, motivo]) => {
      const b = porId.get(id);
      return b && b.tipo !== "EMPLEADO_AXO" ? { ...b, motivo } : null;
    })
    .filter((b): b is Beneficio & { motivo: string } => b !== null);
  const usados = new Set([...axo, ...destacados].map((b) => b.id));
  const resto = vigentes
    .filter((b) => !usados.has(b.id))
    .sort((a, b) => a.marca.localeCompare(b.marca, "es", { sensitivity: "base" }));
  const categorias = [...new Set([...destacados, ...resto].flatMap((b) => b.categorias))].sort((a, b) =>
    a.localeCompare(b, "es")
  );
  return { axo, destacados, resto, categorias };
}

/** Minúsculas, sin acentos: para que «optica» encuentre «Ópticas Devlyn». */
export function normalizarBusqueda(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export function coincide(b: Beneficio, consulta: string): boolean {
  const q = normalizarBusqueda(consulta);
  if (!q) return true;
  return normalizarBusqueda(`${b.marca} ${b.beneficio} ${b.categorias.join(" ")}`).includes(q);
}

/**
 * Respuesta corta del bot de WhatsApp cuando alguien pregunta por descuentos.
 * Va el descuento de Axo y los destacados; el resto se busca en la app.
 */
export function textoParaBot(todos: Beneficio[], hoy: string, enlaceApp: string): string {
  const { axo, destacados } = armarCatalogo(todos, hoy);
  const lineas = [
    "🎁 *Tus beneficios como colaborador de Axo* (BenefitHub)",
    "",
    ...(axo.length ? ["*Descuento de empleado* (con tu credencial o recibo Axo):", ...axo.map((b) => `• ${b.marca}: ${b.beneficio}`), ""] : []),
    "*Los más útiles para el equipo:*",
    ...destacados.slice(0, 8).map((b) => `• ${b.marca}: ${b.beneficio}`),
    "",
    `Todos, con cómo usarlos: ${enlaceApp}`
  ];
  return lineas.join("\n");
}

/**
 * ¿Pregunta por los descuentos de empleado? Va acotado a propósito: «descuento»
 * a secas también es el margen DTO de la tienda, y esa pregunta es de KPIs.
 */
export function pideBeneficios(texto: string): boolean {
  const t = normalizarBusqueda(texto);
  return (
    /\b(benefit ?hub|beneficios?|convenios?|cupon(es)?)\b/.test(t) ||
    /\bdescuentos? (de|para) (empleados?|colaboradores?|nosotros|mi|el equipo|axo)\b/.test(t)
  );
}
