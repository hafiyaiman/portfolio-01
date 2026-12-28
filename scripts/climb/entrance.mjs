// What only the build needs of the entrance at Genting Sempah. Where it stands is in components/game/environment/entrance.ts; scenery/entrance.mjs builds it, ground.mjs lays the lawn.
import { besideRoad, ISLAND } from '../../components/game/environment/entrance.ts';

export { besideRoad, GUARDHOUSE, GUARDHOUSE_FRAME, ISLAND, lawnAt, placeAt, SIGN } from '../../components/game/environment/entrance.ts';

const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/** Posts with chains between the ways, before the island. */
export const CHAIN = { from: 61, to: 78 };
const OPENS = 48, CLOSES = 140;
/** Metres of ground between the ways that the island needs. */
export const islandGround = d => ISLAND.wide * Math.min(smooth((d - OPENS) / (ISLAND.from - OPENS)), smooth((CLOSES - d) / (CLOSES - ISLAND.to)));

/** Kept free of the forest, signs and concrete slopes. */
export const lawnOutline = () => {
  const near = [], far = [];
  for (let d = 58; d <= 102; d += 4) { const p = besideRoad(d, 3.4), q = besideRoad(d, 10); near.push([p.x, p.z]); far.unshift([q.x, q.z]); }
  return [...near, ...far];
};

/** Pines in two rows behind the wall: { x, z, scale }. */
export const PINES = [[12.6, 60, 5.2, 0], [17.2, 62.5, 5.2, 1]].flatMap(([past, from, gap, row]) => Array.from({ length: 13 }, (_, i) => {
  const wander = Math.sin(i * 12.9 + row * 4.1), other = Math.sin(i * 7.7 + row * 2.3);
  return { ...besideRoad(from + i * gap + wander * 0.8, past + other * 0.7), scale: 1.02 + 0.2 * Math.abs(wander) + 0.12 * other };
}));
