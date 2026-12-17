/** Transformación de una exportación clásica. Solo presentación y visibilidad. */
export const abrir = "Continuar con correo";
export const cerrar = "Ocultar formulario";
export const visibilidad = "{{ !accesoCorreo.value }}";

const boton = `<ToggleButton
            id="accesoCorreo"
            marginType="normal"
            styleVariant="outline"
            text="{{ self.value ? '${cerrar}' : '${abrir}' }}"
            value={false}
          />`;

function cambiar(texto: string, patron: RegExp, valor: string) {
  if (texto.match(new RegExp(patron, "g"))?.length !== 1) {
    throw new Error("Revisar la exportación de Retool. Se esperaba una sola coincidencia de " + patron);
  }
  return texto.replace(patron, () => valor);
}

export function adaptarPagina(pagina: string, titulo: string) {
  if (!pagina.includes("/auth/login") || !pagina.includes('id="LoginWithGoogleButton"') ||
      !pagina.includes('id="LoginForm"')) {
    throw new Error("Se requiere la plantilla original de acceso con Google y recuperación.");
  }

  // En la versión pública ya existe el botón. Solo actualizamos el título.
  if (pagina.includes('id="accesoCorreo"')) {
    if (!pagina.includes('<ToggleButton') || !pagina.includes('correo-abierto')) {
      throw new Error("No se reconoce el control de correo de La tienda.");
    }
    const bloque = /<Text\s+id="FormTitle"[\s\S]*?\/>/;
    const original = pagina.match(bloque)?.[0] ?? "";
    const nuevo = cambiar(original, /value=\{[\s\S]*?\}(?=\s+verticalAlign=)/, "value={" + JSON.stringify(titulo) + "}");
    return cambiar(pagina, bloque, nuevo);
  }

  // Admite la versión inicial y la versión Siete ya instalada.
  let salida = cambiar(pagina, /<Text\s+id="FormTitle"[\s\S]*?\/>/,
    `<Text
            id="FormTitle"
            marginType="normal"
            horizontalAlign="center"
            value={${JSON.stringify(titulo)}}
            verticalAlign="center"
          />`);
  salida = cambiar(salida, /<Text\s+id="text1"[\s\S]*?\/>/, boton);
  for (const id of ["EmailInput", "PasswordInput", "formButton1"]) {
    salida = cambiar(salida, new RegExp(`id="${id}"`), `id="${id}"\n            hidden="${visibilidad}"`);
  }
  salida = cambiar(salida, /hidden="{{ !login\.error }}"/, 'hidden="{{ !accesoCorreo.value || !login.error }}"');
  // El orden del teclado debe dejar la recuperación detrás del formulario.
  const enlace = salida.match(/<Text\s+id="text2"[\s\S]*?\/>/)?.[0];
  if (!enlace?.includes("/auth/login")) throw new Error("Revisar enlace de respaldo.");
  salida = cambiar(salida, /<Text\s+id="text2"[\s\S]*?\/>\s*/, "");
  return cambiar(salida, /(?=<Event\s+id="[^"]+"\s+event="submit")/, enlace + "\n          ");
}

export function adaptarPosiciones(original: string) {
  const elementos = JSON.parse(original);
  if (elementos.accesoCorreo?.container === "LoginForm") return original;
  if (elementos.text1?.container !== "LoginForm" || elementos.text2?.container !== "LoginForm" ||
      !elementos.ErrorAlert || elementos.accesoCorreo) {
    throw new Error("La distribución de la plantilla ha cambiado.");
  }
  elementos.accesoCorreo = { ...elementos.text1, col: 0, width: 12, height: 1 };
  delete elementos.text1;
  elementos.text2.row = Math.ceil(elementos.ErrorAlert.row + elementos.ErrorAlert.height);
  return JSON.stringify(elementos, null, 2) + "\n";
}
