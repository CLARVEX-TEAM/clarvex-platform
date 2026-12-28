/** Nada encima de la pantalla: ni la bienvenida, ni el candado, ni un aviso por aceptar. */
export function pantallaLibre(banda: Element) {
  if (document.visibilityState !== "visible") return false;
  const { left, top, width, height } = banda.getBoundingClientRect();
  return banda.contains(document.elementFromPoint(left + width / 2, top + height / 2));
}
