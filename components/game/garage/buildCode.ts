import { CATEGORIES, PAINTS, validateBuild, type Build, type Category } from "./catalog.ts";

// Digits are option positions, so the catalogue may only grow at the end of its
// lists. Any other change needs a new first digit.
const FORMAT = "1";

export function encodeBuild(build: Build): string {
  const paint = Math.max(0, PAINTS.findIndex(({ color }) => color === build.paint));
  return FORMAT + CATEGORIES.map(category => build.parts[category]).join("") + paint;
}

export function decodeBuild(code: string): Build {
  if (code.length !== CATEGORIES.length + 2 || code[0] !== FORMAT) return validateBuild(null);
  const parts = Object.fromEntries(CATEGORIES.map((category, i) => [category, Number(code[i + 1])])) as Record<Category, number>;
  return validateBuild({ parts, paint: PAINTS[Number(code[code.length - 1])]?.color });
}
