import type { Quality } from "../graphics/quality.ts";

// Writing a value again makes the browser lay out and paint the dials, even when it is the same.
export function writeText(node: Element | null, text: string) {
  if (node && node.textContent !== text) node.textContent = text;
}

export function writeAttribute(node: Element | null, name: string, value: string) {
  if (node && node.getAttribute(name) !== value) node.setAttribute(name, value);
}

/** Milliseconds between two updates of the dials and maps. Painting them costs a phone several milliseconds. */
export const hudInterval = (effects: Quality["effects"]) => (effects === "low" ? 50 : 0);
