import { BoxGeometry, BufferAttribute, Mesh, type BufferGeometry, type Material } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Car, PlateSpot } from "../garage/cars.ts";
import type { Build } from "../garage/catalog.ts";

/** Width by height of the picture that livery.ts draws. */
export const PLATE_PICTURE = [512, 112] as const;
const THICK = 0.01;

/** The place on the picture is moved by one, so 0, which other parts of the car have, is no plate. */
function board(width: number, { y, z, lean }: PlateSpot, front: boolean): BufferGeometry {
  const box = new BoxGeometry(width, width * PLATE_PICTURE[1] / PLATE_PICTURE[0], THICK), { uv } = box.attributes, places = new Float32Array(uv.count * 2).fill(1.002);
  // The side of a box that looks ahead is its fifth, and each has four corners.
  for (let i = 16; i < 20; i++) places.set([1 + uv.getX(i), 2 - uv.getY(i)], i * 2);
  box.setAttribute("plateUv", new BufferAttribute(places, 2));
  box.deleteAttribute("uv");
  return box.rotateX(-lean).rotateY(front ? 0 : Math.PI).translate(0, y, z);
}

/** The front and rear plate, to be put into the body. They take the car's paint, whose shader draws the text, so a friend's plate is no extra draw call.
 * Null without a text, and for the Civic, which has plates in its model. */
export function numberPlates({ plates, bodyScale }: Car, build: Build, paint: Material): Mesh | null {
  if (!plates || !build.plate) return null;
  const { width, front, rear } = plates, boards = [board(width, front[build.parts.front] ?? front[0], true), board(width, rear, false)];
  const geometry = mergeGeometries(boards);
  boards.forEach(each => each.dispose());
  // The body is scaled afterwards.
  geometry.scale(1 / bodyScale[0], 1 / bodyScale[1], 1 / bodyScale[2]);
  const mesh = new Mesh(geometry, paint);
  mesh.name = "Number plates";
  return mesh;
}
