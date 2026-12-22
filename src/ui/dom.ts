/** Crea un elemento con clase, texto, atributos e hijos. */
export function el<K extends keyof HTMLElementTagNameMap>(
  etiqueta: K,
  opciones: { clase?: string; texto?: string; atributos?: Record<string, string> } = {},
  hijos: readonly (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const nodo = document.createElement(etiqueta);
  if (opciones.clase !== undefined) nodo.className = opciones.clase;
  if (opciones.texto !== undefined) nodo.textContent = opciones.texto;
  for (const [nombre, valor] of Object.entries(opciones.atributos ?? {})) nodo.setAttribute(nombre, valor);
  nodo.append(...hijos);
  return nodo;
}
