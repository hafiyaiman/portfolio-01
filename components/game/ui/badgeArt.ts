/** The club badge of the game: the mountain in front of the sun, in a ring. `scripts/build-game-icons.mjs` draws the phone icons from it. */
export const BADGE = { x: 300, y: 146, radius: 140 };

const INK = "#0b2530", PAPER = "#fff1dc", PICK = "#ffcf33", SUN = "#ff4b2b", MOUNTAIN = "#0f4550";
const round = (x: number, y: number, r: number) => `M${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}Z`;
const road = "M326 261C322 240 220 264 218 233C217 213 252 210 282 206C356 196 394 180 350 158C316 141 256 144 270 121C279 107 319 111 314 92C311 79 301 78 301 62";

/** From the back to the front. */
export const BADGE_ART: { d: string; fill: string; stroke?: string; width?: number }[] = [
  { d: round(306, 152, 143), fill: INK },
  { d: round(BADGE.x, BADGE.y, BADGE.radius), fill: PAPER, stroke: INK, width: 8 },
  { d: round(BADGE.x, BADGE.y, 124), fill: SUN },
  { d: round(BADGE.x, 100, 62), fill: PICK },
  { d: "M184 190L262 92L300 46L340 96L416 190A124 124 0 0 1 184 190Z", fill: MOUNTAIN, stroke: INK, width: 7 },
  { d: road, fill: "none", stroke: INK, width: 15 },
  { d: road, fill: "none", stroke: PICK, width: 7 },
  { d: round(BADGE.x, BADGE.y, 124), fill: "none", stroke: INK, width: 6 },
];
