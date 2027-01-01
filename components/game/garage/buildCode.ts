import { CAR_LIVERIES, CATEGORIES, LIVERIES, PAINTS, validateBuild, type Build, type CarId, type Category } from "./catalog.ts";

// The first digit is the car. The others are option positions, so the catalogue may
// only grow at the end of its lists. Any other change needs a new first digit.
// How a car is set up is not sent: nobody else can see it.
// A car without parts has a 0 in their place, which once was the engine of an S70. Cars with liveries have theirs there.
// The text of a number plate is sent beside the code.
// The paint comes last: one digit for a position in PAINTS, or seven for any other colour. The room server
// lets 16 digits through, so the last bit of blue, which nobody can see, is left out.
const DIGITS: Record<CarId, string> = { s15: "1", s70: "2", saga: "3", x50: "4", axia: "5", myvi: "6", civic: "7", satria: "8" };
/** The car of a build, from its first digit. */
export const carIn = (code: string) => (Object.keys(DIGITS) as CarId[]).find(id => DIGITS[id] === code[0]) ?? "s15";

export function encodeBuild(build: Build): string {
  const listed = PAINTS.findIndex(({ color }) => color === build.paint);
  const paint = listed >= 0 ? String(listed) : String(parseInt(build.paint.slice(1), 16) >> 1).padStart(7, "0");
  return DIGITS[build.car] + (build.car === "s15" ? CATEGORIES.map(category => build.parts[category]).join("") : CAR_LIVERIES[build.car] ? LIVERIES.indexOf(build.livery) : "0") + paint;
}

export function decodeBuild(code: string): Build {
  const car = carIn(code), end = car === "s15" ? CATEGORIES.length + 1 : 2, last = code.slice(end);
  if (code[0] !== DIGITS[car] || !/^(\d|\d{7})$/.test(last)) return validateBuild(null);
  const paint = last.length === 1 ? PAINTS[Number(last)]?.color : `#${(Number(last) * 2).toString(16).padStart(6, "0")}`;
  if (car !== "s15") return validateBuild({ car, paint, ...(CAR_LIVERIES[car] && { livery: LIVERIES[Number(code[1])] }) });
  const parts = Object.fromEntries(CATEGORIES.map((category, i) => [category, Number(code[i + 1])])) as Record<Category, number>;
  return validateBuild({ parts, paint });
}
