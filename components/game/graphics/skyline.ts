import type { RidgeData } from "./lightingSettings";

/** Distant copy of the resort: metres, display colours 0-255, and corners of outward-facing triangles. */
export type SkylineData = { positions: Float32Array<ArrayBuffer>; colors: Uint8Array<ArrayBuffer>; triangles: Uint16Array<ArrayBuffer> };

export const SKYLINE_STEP = 1 / 8;

/** skyline.bin holds two Uint32 (vertices, triangles), then Int16 positions in steps of 1/8 m, Uint16 corners
 * and three colour bytes per vertex. */
export function decodeSkyline(buffer: ArrayBuffer): SkylineData {
  const [vertices, count] = new Uint32Array(buffer, 0, 2), corners = 8 + vertices * 6;
  return {
    positions: Float32Array.from(new Int16Array(buffer, 8, vertices * 3), value => value * SKYLINE_STEP),
    triangles: new Uint16Array(buffer.slice(corners, corners + count * 6)),
    colors: new Uint8Array(buffer.slice(corners + count * 6, corners + count * 6 + vertices * 3)),
  };
}

/** Puts the resort into the horizon mesh. Both are then painted from far to near in one draw, so nearer hills cover
 * the towers. `paint` is the resort's colour per vertex, with alpha 0 on land. */
export function joinSkyline(land: RidgeData, { positions, colors, triangles }: SkylineData): RidgeData & { paint: Uint8Array<ArrayBuffer> } {
  const first = land.positions.length / 3, count = first + positions.length / 3;
  if (count > 65535) throw new Error("The horizon has too many vertices for 16-bit corners");
  const towers = triangles.map(v => v + first);
  const withTowers = (corners: Uint16Array) => {
    const joined = new Uint16Array(corners.length + towers.length);
    joined.set(corners);
    joined.set(towers, corners.length);
    return joined;
  };
  const all = { positions: new Float32Array(count * 3), light: new Uint8Array(count), triangles: withTowers(land.triangles), coarse: withTowers(land.coarse), paint: new Uint8Array(count * 4) };
  all.positions.set(land.positions);
  all.positions.set(positions, first * 3);
  all.light.set(land.light);
  for (let i = first; i < count; i++) {
    all.paint.set(colors.subarray((i - first) * 3, (i - first) * 3 + 3), i * 4);
    all.paint[i * 4 + 3] = 255;
  }
  return all;
}
