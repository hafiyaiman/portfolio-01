import { CATEGORIES, PAINTS, validateBuild, type Build, type CarId, type Category } from "./catalog.ts";

// The first digit is the car. The others are option positions, so the catalogue may
// only grow at the end of its lists. Any other change needs a new first digit.
// How a car is set up is not sent: nobody else can see it.
// A car without parts has three digits. The second one was the engine of an S70; it is always 0 now.
const DIGITS: Record<CarId, string> = { s15: "1", s70: "2", saga: "3", x50: "4", axia: "5", myvi: "6" };
/** The car of a build, from its first digit. */
export const carIn = (code: string) => (Object.keys(DIGITS) as CarId[]).find(id => DIGITS[id] === code[0]) ?? "s15";

export function encodeBuild(build: Build): string {
  const paint = Math.max(0, PAINTS.findIndex(({ color }) => color === build.paint));
  if (build.car !== "s15") return `${DIGITS[build.car]}0${paint}`;
  return DIGITS.s15 + CATEGORIES.map(category => build.parts[category]).join("") + paint;
}

export function decodeBuild(code: string): Build {
  const paint = PAINTS[Number(code[code.length - 1])]?.color;
  if (code.length === 3 && carIn(code) !== "s15") return validateBuild({ car: carIn(code), paint });
  if (code.length !== CATEGORIES.length + 2 || code[0] !== DIGITS.s15) return validateBuild(null);
  const parts = Object.fromEntries(CATEGORIES.map((category, i) => [category, Number(code[i + 1])])) as Record<Category, number>;
  return validateBuild({ parts, paint });
}
