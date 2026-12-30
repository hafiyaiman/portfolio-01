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
/** A paint is one of these or any other colour, as `#rrggbb` in small letters. */
const isPaint = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/.test(value);
/** The parts above fit the S15 only. */
export type CarId = "s15" | "s70" | "saga" | "x50" | "axia" | "myvi";
/** How a car is set up to drive. Each car keeps its own choice. The first one is what a new player gets.
 *  Drift needs driven rear wheels, so a front-driven car never has it. */
export type SetupId = "stock" | "modded" | "drift";
const FRONT_DRIVEN = ["modded", "stock"] satisfies SetupId[];
export const SETUPS = { s15: ["drift", "stock", "modded"], s70: FRONT_DRIVEN, saga: FRONT_DRIVEN, x50: FRONT_DRIVEN, axia: FRONT_DRIVEN, myvi: FRONT_DRIVEN } satisfies Record<CarId, SetupId[]>;
export const isCar = (value: unknown): value is CarId => typeof value === "string" && Object.hasOwn(SETUPS, value);
export type Setups = { [car in CarId]: (typeof SETUPS)[car][number] };
export type Build = { car: CarId; setups: Setups; parts: Record<Category, number>; paint: string };
export const DEFAULT_BUILD: Build = { car: "s15", setups: { s15: "drift", s70: "modded", saga: "modded", x50: "modded", axia: "modded", myvi: "modded" }, parts: { front: 0, rear: 0, bonnet: 0, skirts: 0, spoiler: 0, trunk: 0, fenders: 0, widebody: 0 }, paint: PAINTS[0].color };
export function validateBuild(value: unknown): Build {
  const input = value as Partial<Build> | null;
  const parts = { ...DEFAULT_BUILD.parts };
  for (const category of CATEGORIES) {
    const option = input?.parts?.[category];
    if (typeof option === "number" && Number.isInteger(option) && option >= 0 && option < CATALOG[category].options.length) parts[category] = option;
  }
  const car = isCar(input?.car) ? input.car : DEFAULT_BUILD.car;
  const setupOf = <T extends CarId>(id: T) => (SETUPS[id] as Setups[T][]).find(setup => setup === input?.setups?.[id]) ?? DEFAULT_BUILD.setups[id];
  return { car, setups: { s15: setupOf("s15"), s70: setupOf("s70"), saga: setupOf("saga"), x50: setupOf("x50"), axia: setupOf("axia"), myvi: setupOf("myvi") }, parts, paint: isPaint(input?.paint) ? input.paint : DEFAULT_BUILD.paint };
}
export function selectedParts(build: Build) {
  const valid = validateBuild(build);
  return new Set(CATEGORIES.flatMap(category => CATALOG[category].options[valid.parts[category]].parts));
}
export const CUSTOM_PARTS = new Set(CATEGORIES.flatMap(category => CATALOG[category].options.flatMap(option => option.parts)));
