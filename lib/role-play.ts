/**
 * Role play de venta: gerencia observa a una persona del equipo atendiendo a un
 * cliente --real o actuado-- y marca qué hizo de una lista fija.
 *
 * La lista es la del formato en papel que la tienda ya usaba (ROLE PLAY,
 * TH San Agustín, enero de 2026), en el mismo orden y diciendo lo mismo; solo
 * se corrigieron acentos («Realizo» → «Realizó»). Cambiar lo que dice un punto
 * cambia lo que se mide y deja de compararse con los role plays anteriores, así
 * que un cambio aquí es una decisión, no una corrección.
 *
 * ⚠️ Los `id` no se renombran NUNCA: son la llave con la que se guardó cada
 * marca. Renombrar uno deja todos los role plays viejos con ese punto en blanco.
 *
 * ⚠️ **El puntaje es marcados entre el total, sin pesos.** Las estrellas del
 * papel señalan conductas clave pero NO valen más: comprobado con los cuatro
 * formatos llenos que entregó la tienda --12, 14, 15 y 16 de 19 dan 63 %,
 * 74 %, 79 % y 84 %, exactamente lo que imprimieron--. Si las estrellas
 * pesaran, ninguno cuadraría.
 */

export type RolePlayItem = { id: string; texto: string; clave: boolean }
export type RolePlaySeccion = { id: string; titulo: string; items: RolePlayItem[] }

export const ROLE_PLAY: RolePlaySeccion[] = [
  {
    id: "prechequeo",
    titulo: "PRECHEQUEO",
    items: [{ id: "ubica-mercancia", texto: "El asesor ubica donde se encuentra la mercancía y los news arrivals", clave: false }]
  },
  {
    id: "inspirar",
    titulo: "\"INSPIRAR\"",
    items: [
      { id: "tipo-abordaje", texto: "El asesor identificó el tipo de abordaje que realizó con el cliente", clave: true },
      { id: "saludo", texto: "Saludó al cliente mirándolo a los ojos y con una sonrisa", clave: true },
      { id: "frases-poder", texto: "Utilizó frases de poder", clave: false }
    ]
  },
  {
    id: "comprometer",
    titulo: "\"COMPROMETER\"",
    items: [
      { id: "tres-preguntas", texto: "Realizó al menos tres preguntas de investigación para conocer las necesidades del cliente", clave: true },
      { id: "probador", texto: "Intentó llevar al cliente al probador y trabajar el probador", clave: true },
      { id: "look-completo", texto: "Adicionó un producto para ofrecer un look completo", clave: true },
      { id: "zapatos-accesorios", texto: "Ofreció zapatos y/o accesorios en el vestidor para complementar el outfit", clave: false }
    ]
  },
  {
    id: "entregar",
    titulo: "\"ENTREGAR\"",
    items: [
      { id: "nombre", texto: "Mencionó su nombre y preguntó al cliente el suyo antes de entrar a probador", clave: false },
      { id: "caracteristicas", texto: "Mencionó mínimo 2 características y beneficios de cada producto que mostró", clave: true },
      { id: "objeciones", texto: "Aplicó y manejó de forma correcta las objeciones con el cuadrante HOW", clave: false },
      { id: "wordy", texto: "Mencionó mínimo 1 WORDY durante el proceso de venta", clave: false },
      { id: "twist", texto: "Mencionó el twist de alguna prenda", clave: false },
      { id: "conocimiento", texto: "El asesor demuestra conocimiento del producto", clave: false }
    ]
  },
  {
    id: "celebrar",
    titulo: "\"CELEBRAR\"",
    items: [
      { id: "accesorios", texto: "Mostró relojes, lentes, cartera o fragancia y dejó que el cliente interactúe con el producto", clave: false },
      { id: "crm", texto: "Solicitó e ingresó los datos completos del cliente al CRM", clave: true },
      { id: "facturacion", texto: "Brindó servicio de facturación al cliente", clave: false },
      { id: "medallia", texto: "Invitó al cliente a contestar la encuesta de satisfacción a través de Medallia", clave: false },
      { id: "despedida", texto: "Agradeció la compra, despidió e invitó a volver", clave: true }
    ]
  }
]

export const ROLE_PLAY_ITEMS: RolePlayItem[] = ROLE_PLAY.flatMap((seccion) => seccion.items)
const IDS = new Set(ROLE_PLAY_ITEMS.map((item) => item.id))

export const MODALIDADES = ["ACTUADO", "CON_CLIENTE"] as const
export type Modalidad = (typeof MODALIDADES)[number]

/**
 * Solo los ids que existen en la lista. Uno desconocido se descarta y no cuenta:
 * contarlo subiría el puntaje por algo que la lista no mide.
 */
export function marcadosValidos(marcados: Iterable<string>): string[] {
  const vistos = new Set<string>()
  for (const id of marcados) if (IDS.has(id)) vistos.add(id)
  return ROLE_PLAY_ITEMS.map((item) => item.id).filter((id) => vistos.has(id))
}

/** Porcentaje entero, redondeado como en el papel: 12 de 19 → 63. */
export function puntajeRolePlay(marcados: Iterable<string>): number {
  return Math.round((marcadosValidos(marcados).length / ROLE_PLAY_ITEMS.length) * 100)
}

/**
 * El punto de color junto al puntaje.
 *
 * ⚠️ Los cortes NO vienen en el formato: se dedujeron de los cuatro llenos --63
 * y 74 en rojo, 79 y 84 en naranja-- y se fijaron en 75 y 90. Lo que no se ve
 * en esos ejemplos es dónde empieza el verde; si la tienda usa otro corte, se
 * cambia aquí y en ningún otro lado.
 */
export type NivelRolePlay = "rojo" | "naranja" | "verde"
export const CORTES_ROLE_PLAY = { naranja: 75, verde: 90 } as const

export function nivelRolePlay(puntaje: number): NivelRolePlay {
  if (puntaje >= CORTES_ROLE_PLAY.verde) return "verde"
  if (puntaje >= CORTES_ROLE_PLAY.naranja) return "naranja"
  return "rojo"
}

/** La marca del encabezado, sacada del nombre de la tienda («TH SAN AGUSTIN»). */
export function marcaDeTienda(nombre: string): { nombre: string; bandera: boolean } {
  const limpio = nombre.trim().toUpperCase()
  if (/^(TH|TOMMY)\b/.test(limpio)) return { nombre: "TOMMY HILFIGER", bandera: true }
  if (/^(CK|CALVIN)\b/.test(limpio)) return { nombre: "CALVIN KLEIN", bandera: false }
  if (/^GUESS\b/.test(limpio)) return { nombre: "GUESS", bandera: false }
  return { nombre: limpio.split(/\s+/)[0] ?? "", bandera: false }
}

/** Quién puede registrar role plays y ver los de toda la tienda. */
export function esGerencia(session: { role: string; platformAdmin?: boolean }): boolean {
  return session.role === "GERENTE" || session.role === "SUBGERENTE" || session.platformAdmin === true;
}
