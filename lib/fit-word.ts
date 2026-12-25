/** Average glyph width of the heading face, in em, with a little slack. */
const GLYPH_EM = 0.92;

/**
 * Font size that never lets the longest word outgrow its container. The parent
 * needs `@container`.
 */
export function fitWord(text: string, size: string) {
  const longest = Math.max(...text.split(" ").map((word) => word.length));

  return { fontSize: `min(${size}, ${(100 / (longest * GLYPH_EM)).toFixed(2)}cqi)` };
}
