// The untouched hill under the climb: the loop's own terrain inside its rectangle, the survey outside, joined without a step.
import { readAccessor, readGlb } from '../lib/glb.mjs';
import { readSurvey } from './sources.mjs';

/** Terrain vertices of loop and climb stand on one grid of this many metres. */
export const STEP = 6;
/** The loop's terrain rectangle. */
export const LOOP_AREA = { minX: -948, minZ: -2430, maxX: 2250, maxZ: 690 };
// The loop's outer ground is up to 140 m off the survey, so the difference fades out over this distance.
const FADE = 700;

/** Heights of the loop's terrain vertices by grid position. */
export async function readLoopGrid(path = 'public/maps/genting/blender/course.glb') {
  const { gltf, views } = await readGlb(path);
  const [primitive] = gltf.meshes[gltf.nodes.find(node => node.name === 'Terrain').mesh].primitives, p = readAccessor(gltf, views, primitive.attributes.POSITION);
  const columns = (LOOP_AREA.maxX - LOOP_AREA.minX) / STEP + 1, rows = (LOOP_AREA.maxZ - LOOP_AREA.minZ) / STEP + 1, heights = new Float32Array(columns * rows).fill(-Infinity);
  // The closing underside shares border positions with the surface and lies below it.
  for (let i = 0; i < p.length; i += 3) {
    const at = Math.round((p[i + 2] - LOOP_AREA.minZ) / STEP) * columns + Math.round((p[i] - LOOP_AREA.minX) / STEP);
    heights[at] = Math.max(heights[at], p[i + 1]);
  }
  return { columns, rows, heights };
}

export async function readLand() {
  const [{ columns, rows, heights }, surveyAt] = await Promise.all([readLoopGrid(), readSurvey()]);
  const loopAt = (x, z) => {
    const u = Math.min(columns - 1.000001, (x - LOOP_AREA.minX) / STEP), v = Math.min(rows - 1.000001, (z - LOOP_AREA.minZ) / STEP), i = Math.floor(u), j = Math.floor(v), at = j * columns + i;
    const south = heights[at] + (heights[at + 1] - heights[at]) * (u - i), north = heights[at + columns] + (heights[at + columns + 1] - heights[at + columns]) * (u - i);
    return south + (north - south) * (v - j);
  };
  const clampX = x => Math.min(LOOP_AREA.maxX, Math.max(LOOP_AREA.minX, x)), clampZ = z => Math.min(LOOP_AREA.maxZ, Math.max(LOOP_AREA.minZ, z));
  const gaps = new Map();
  const gapAt = (x, z) => {
    const key = `${x},${z}`;
    if (!gaps.has(key)) gaps.set(key, loopAt(x, z) - surveyAt(x, z));
    return gaps.get(key);
  };
  const inside = (x, z) => x >= LOOP_AREA.minX && x <= LOOP_AREA.maxX && z >= LOOP_AREA.minZ && z <= LOOP_AREA.maxZ;
  /** Height of the hill before any road is cut into it. */
  const landAt = (x, z) => {
    if (inside(x, z)) return loopAt(x, z);
    const bx = clampX(x), bz = clampZ(z), away = Math.hypot(x - bx, z - bz), survey = surveyAt(x, z);
    if (away >= FADE) return survey;
    // Farther out, the border is averaged over a longer stretch, so its small bumps do not run on as ribs.
    const reach = away * 0.6, alongX = bx === x;
    let sum = 0;
    for (let i = -4; i <= 4; i++) {
      const shift = Math.round(i * reach / 4 / STEP) * STEP;
      const px = alongX ? clampX(bx + shift) : bx, pz = alongX ? bz : clampZ(bz + shift);
      sum += gapAt(px, pz) * (5 - Math.abs(i)) / 25;
    }
    const t = away / FADE;
    return survey + sum * (1 - t * t * (3 - 2 * t));
  };
  return { landAt, surveyAt, inside };
}
