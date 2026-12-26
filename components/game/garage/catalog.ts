// Saved builds and rooms store positions in these lists, so new options go at the end.
// Some options bring small parts that fit nothing else, such as fog lamps and badges.
export const CATALOG = {
  front: { label: "Front bumper", options: [
    { name: "Original", parts: [272, 56, 57, 58] }, { name: "Street 01", parts: [263] }, { name: "Street 02", parts: [270, 267] }, { name: "Track 01", parts: [278] },
  ] },
  rear: { label: "Rear bumper", options: [
    { name: "Original", parts: [256] }, { name: "Street 01", parts: [259] }, { name: "Track 01", parts: [260] },
  ] },
  bonnet: { label: "Bonnet", options: [
    { name: "Original", parts: [165, 147] }, { name: "Alternative", parts: [164, 147] }, { name: "Exposed engine", parts: [] },
  ] },
  skirts: { label: "Side skirts", options: [
    { name: "Original", parts: [63, 69] }, { name: "Extended", parts: [67, 73] }, { name: "Street", parts: [68, 74] }, { name: "Wide", parts: [65, 71] },
  ] },
  spoiler: { label: "Rear wing", options: [
    { name: "None", parts: [] }, { name: "Low lip", parts: [48] }, { name: "Raised wing", parts: [51, 49, 50] },
    { name: "GT wing 01", parts: [47] }, { name: "GT wing 02", parts: [53] }, { name: "GT wing 03", parts: [54] },
  ] },
  trunk: { label: "Trunk", options: [
    { name: "Original lid", parts: [10, 145] }, { name: "Smooth lid", parts: [10] }, { name: "Stripped frame", parts: [9, 8] },
  ] },
  fenders: { label: "Front fenders", options: [
    { name: "Original flared", parts: [214, 219] },
    { name: "Slim", parts: [215, 220] },
    { name: "Slim black", parts: [216, 221] },
    { name: "Wide", parts: [217, 222] },
    { name: "Vented", parts: [218, 223] },
  ] },
  widebody: { label: "Widebody", options: [
    { name: "Original shell", parts: [103] },
    { name: "Wide rear arches", parts: [104] },
    { name: "Slim rear arches", parts: [105, 80, 82] },
  ] },
};
export type Category = keyof typeof CATALOG;
export const CATEGORIES = Object.keys(CATALOG) as Category[];
export const PAINTS = [
  { name: "Pearl silver", color: "#bbc7ce" }, { name: "Midnight", color: "#202830" },
  { name: "Racing red", color: "#af2029" }, { name: "Glacier", color: "#e4e9e6" },
  { name: "Petrol blue", color: "#17687c" }, { name: "Acid yellow", color: "#c9d63a" },
];
/** How many engines each car has. The parts above fit the S15 only. */
const ENGINES = { s15: 1, s70: 2 };
export type CarId = keyof typeof ENGINES;
export type Build = { car: CarId; engine: number; parts: Record<Category, number>; paint: string };
export const DEFAULT_BUILD: Build = { car: "s15", engine: 0, parts: { front: 0, rear: 0, bonnet: 0, skirts: 0, spoiler: 0, trunk: 0, fenders: 0, widebody: 0 }, paint: PAINTS[0].color };
export function validateBuild(value: unknown): Build {
  const input = value as Partial<Build> | null;
  const parts = { ...DEFAULT_BUILD.parts };
  for (const category of CATEGORIES) {
    const option = input?.parts?.[category];
    if (typeof option === "number" && Number.isInteger(option) && option >= 0 && option < CATALOG[category].options.length) parts[category] = option;
  }
  const car = input?.car && Object.hasOwn(ENGINES, input.car) ? input.car : DEFAULT_BUILD.car;
  const engine = Number.isInteger(input?.engine) && input!.engine! >= 0 && input!.engine! < ENGINES[car] ? input!.engine! : 0;
  return { car, engine, parts, paint: PAINTS.some(p => p.color === input?.paint) ? input!.paint! : DEFAULT_BUILD.paint };
}
export function selectedParts(build: Build) {
  const valid = validateBuild(build);
  return new Set(CATEGORIES.flatMap(category => CATALOG[category].options[valid.parts[category]].parts));
}
export const CUSTOM_PARTS = new Set(CATEGORIES.flatMap(category => CATALOG[category].options.flatMap(option => option.parts)));
