/**
 * Quién escribió por WhatsApp, sin depender del formato del identificador.
 *
 * ⚠️ `UserPhone` guarda `52` + 10 dígitos, pero un celular mexicano llega como
 * `521…@s.whatsapp.net`, y con la privacidad nueva puede llegar como `…@lid`,
 * que NO es un teléfono: el número real viaja aparte, en `remoteJidAlt`.
 * Comparar el texto tal cual ignora a los empleados sin dar ningún error.
 */
export function diezDigitosDelRemitente(remoteJid: string, remoteJidAlt?: string | null): string | null {
  const jid = remoteJid.endsWith("@lid") ? remoteJidAlt ?? "" : remoteJid;
  const digitos = jid.split("@")[0].split(":")[0].replace(/\D/g, "");
  return digitos.length >= 10 ? digitos.slice(-10) : null;
}

/**
 * Cómo se le pasa un teléfono a Evolution para MANDAR un mensaje.
 *
 * ⚠️ Los dígitos solos, nunca `52…@s.whatsapp.net`. Con el sufijo, Evolution
 * busca ESE identificador exacto, y un celular mexicano está registrado como
 * `521…`: contesta 400 «exists: false» y el aviso no sale. Sin sufijo hace la
 * consulta normal y encuentra el `521…`. Comprobado el 18 nov 2026 contra los
 * cinco teléfonos de la tienda: sin sufijo existían los cinco; con sufijo
 * fallaban a ratos, y así se perdió el reporte de venta del fin de semana del
 * 14 y 15 de noviembre sin que nadie lo notara.
 *
 * Un identificador que ya trae `@` (un grupo, un `@lid`) se respeta tal cual.
 */
export function numeroParaEnviar(telefono: string): string {
  return telefono.includes("@") ? telefono : telefono.replace(/\D/g, "");
}
