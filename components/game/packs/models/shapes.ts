import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** A piece of a picture: from left to right and from bottom to top, each 0 to 1. */
export type Area = [u0: number, u1: number, v0: number, v1: number];

/** One part with a colour and its piece of the picture. `moved` is where its points go once the thing has opened or folded. */
export function part(geometry: BufferGeometry, { color = "#ffffff", area = [0, 1, 0, 1], moved }: { color?: string; area?: Area; moved?: (point: Vector3) => Vector3 } = {}) {
  const { position, uv } = geometry.attributes, { r, g, b } = new Color(color), [u0, u1, v0, v1] = area;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  const colors = new Float32Array(position.count * 3), places = new Float32Array(position.count * 3), point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    colors.set([r, g, b], i * 3);
    point.fromBufferAttribute(position, i);
    (moved ? moved(point.clone()) : point).toArray(places, i * 3);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.morphAttributes.position = [new Float32BufferAttribute(places, 3)];
  return geometry;
}

export function join(parts: BufferGeometry[], groups = false) {
  const whole = mergeGeometries(parts, groups);
  for (const one of parts) one.dispose();
  return whole;
}
