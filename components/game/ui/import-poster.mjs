// Draws the mountain of the menus from the real road. Run after the route changes: node components/game/ui/import-poster.mjs
import { writeFileSync } from "node:fs";
import { CLIMB_POINTS } from "../environment/climbRoute.mjs";
import { ROUTE_POINTS } from "../environment/gentingRoute.mjs";

const WIDTH = 1600, HEIGHT = 900;
// Seen from the south and high above: farther is higher up and smaller.
const south = CLIMB_POINTS[0][2], points = [...CLIMB_POINTS, ...ROUTE_POINTS];
const see = ([x, y, z]) => {
  const near = 1 / (1 + (south - z) * 0.00004);
  return [1130 + x * 0.17 * near, 770 - (y + 593) * 0.3 * near - (south - z) * 0.046 * near];
};
const road = [];
for (const point of points) {
  const p = see(point), last = road.at(-1);
  if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 2.4) road.push(p);
}
const line = list => `M${list.map(p => p.map(v => v.toFixed(1)).join(" ")).join("L")}`;

// A repeatable roughness for the ridges.
const random = seed => { const v = Math.sin(seed * 127.1) * 43758.5453; return v - Math.floor(v); };
const noise = (x, seed) => { const i = Math.floor(x), t = x - i, s = t * t * (3 - 2 * t); return random(i + seed) * (1 - s) + random(i + 1 + seed) * s; };
const rough = (x, seed) => noise(x / 170, seed) * 0.55 + noise(x / 61, seed + 40) * 0.28 + noise(x / 19, seed + 80) * 0.17;
const ridge = height => {
  const top = [];
  for (let x = -20; x <= WIDTH + 20; x += 10) top.push([x, height(x)]);
  return `${line(top)}L${WIDTH + 20} ${HEIGHT}L-20 ${HEIGHT}Z`;
};
// The mountain under the road: every point of the road stands on its flank.
const flank = x => Math.min(...road.map(p => p[1] + Math.abs(x - p[0]) * 0.62));
const art = {
  FAR: ridge(x => 470 - rough(x, 3) * 170 - 60 * Math.exp(-(((x - 420) / 260) ** 2))),
  MIDDLE: ridge(x => 600 - rough(x, 11) * 190 - 90 * Math.exp(-(((x - 180) / 240) ** 2))),
  MOUNTAIN: ridge(x => flank(x) - 10 + (rough(x, 23) - 0.5) * 26),
  NEAR: ridge(x => 800 - rough(x, 31) * 120 - 110 * Math.exp(-((x / 330) ** 2)) + 60 * Math.exp(-(((x - 1130) / 260) ** 2))),
};
const parts = 5, size = Math.ceil(road.length / parts);
const pieces = Array.from({ length: parts }, (_, i) => line(road.slice(i * size, (i + 1) * size + 1)));
const summit = road.reduce((a, b) => (b[1] < a[1] ? b : a)).map(Math.round);
writeFileSync(new URL("./posterArt.ts", import.meta.url), `// Written by import-poster.mjs from the real road. Do not edit.
${Object.entries(art).map(([name, path]) => `export const ${name} = "${path}";`).join("\n")}
/** The road from Genting Sempah to the resort, nearest piece first. */
export const ROAD = ${JSON.stringify(pieces, null, 2)};
export const WHOLE_ROAD = "${line(road)}";
export const SUMMIT = ${JSON.stringify(summit)};
`);
console.log(road.length, summit, road[0]);
