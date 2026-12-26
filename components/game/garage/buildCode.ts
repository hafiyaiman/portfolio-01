import { CATEGORIES, PAINTS, validateBuild, type Build, type Category } from "./catalog.ts";

// The first digit is the car. The others are option positions, so the catalogue may
// only grow at the end of its lists. Any other change needs a new first digit.
const S15 = "1", S70 = "2";

export function encodeBuild(build: Build): string {
  const paint = Math.max(0, PAINTS.findIndex(({ color }) => color === build.paint));
  if (build.car === "s70") return `${S70}${build.engine}${paint}`;
  return S15 + CATEGORIES.map(category => build.parts[category]).join("") + paint;
}

export function decodeBuild(code: string): Build {
  const paint = PAINTS[Number(code[code.length - 1])]?.color;
  if (code.length === 3 && code[0] === S70) return validateBuild({ car: "s70", engine: Number(code[1]), paint });
  if (code.length !== CATEGORIES.length + 2 || code[0] !== S15) return validateBuild(null);
  const parts = Object.fromEntries(CATEGORIES.map((category, i) => [category, Number(code[i + 1])])) as Record<Category, number>;
  return validateBuild({ parts, paint });
}
