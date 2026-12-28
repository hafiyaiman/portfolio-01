import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from "three";
import { climbSurfaceAt } from "../environment/climb.ts";
import { hasWall, lowerWallAt, medianAt, plazaExtra } from "../environment/toll.ts";
import { routeFrame } from "../environment/route.ts";
import { ROAD_WIDTH, roadSurfaceHeightAt } from "../environment/track.ts";
import { directionOf, RACE_ROUTES, type RaceRouteId } from "../multiplayer/raceRoutes.ts";

/** Two rows of squares, half a metre before the line. */
const SQUARE = 0.75, ROWS = 2, ABOVE = 0.03;
const BESIDE = 0.95, POST = 0.12;
/** Half of the wall, and its foot. */
const WALL_SIDE = 0.4;
const LOW = 5.6, HIGH = 6.8;
export const NIGHT = "#0b2530", SUN = "#ff4b2b";

/** The line across the road, as its driver sees it: `at(metres to the left, metres ahead, height)`. Where a wall divides the road it crosses the driver's side only. */
export function lineOf(route: RaceRouteId) {
  const direction = directionOf(route), distance = RACE_ROUTES[route].end - 0.01, { point, right, tangent } = routeFrame(distance);
  const along = tangent.clone().setY(0).normalize().multiplyScalar(direction), left = right.clone().multiplyScalar(direction);
  const surface = (ahead: number, { x, z }: Vector3) => (route === "loop" ? roadSurfaceHeightAt(x, z) : climbSurfaceAt(distance + direction * ahead, x, z));
  const edge = ROAD_WIDTH / 2 + plazaExtra(distance, direction), wall = hasWall(distance) ? direction * (direction > 0 ? medianAt(distance) : lowerWallAt(distance)) : null;
  const at = (across: number, ahead: number, y?: number) => {
    const place = point.clone().addScaledVector(left, across).addScaledVector(along, ahead);
    return place.setY(y === undefined ? surface(ahead, place) + ABOVE : point.y + y);
  };
  // One post stands on the wall, where there is one.
  return { point, at, from: wall === null ? -edge : wall + WALL_SIDE, to: edge, posts: [wall ?? -edge - BESIDE, edge + BESIDE] };
}
type Line = ReturnType<typeof lineOf>;

/** The squares on the road and the two posts, in one mesh. */
export function lineGeometry({ at, from, to, posts }: Line) {
  const positions: number[] = [], colors: number[] = [];
  const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, color: Color) => {
    for (const corner of [a, b, c, a, c, d]) { positions.push(...corner.toArray()); colors.push(color.r, color.g, color.b); }
  };
  const dark = new Color(NIGHT), light = new Color("#ecebe6"), post = new Color(SUN), columns = Math.round((to - from) / SQUARE), wide = (to - from) / columns;
  for (let row = 0; row < ROWS; row++) for (let column = 0; column < columns; column++) {
    const x = from + column * wide, z = (row - ROWS) * SQUARE;
    quad(at(x, z), at(x, z + SQUARE), at(x + wide, z + SQUARE), at(x + wide, z), (row + column) % 2 ? dark : light);
  }
  for (const side of posts) {
    const corners = [[-POST, -POST], [POST, -POST], [POST, POST], [-POST, POST]];
    corners.forEach(([x, z], i) => {
      const [nextX, nextZ] = corners[(i + 1) % 4];
      quad(at(side + x, z, -1), at(side + nextX, nextZ, -1), at(side + nextX, nextZ, HIGH), at(side + x, z, HIGH), post);
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function bannerGeometry({ at, posts: [right, left] }: Line) {
  const corners = [at(left, 0, LOW), at(right, 0, LOW), at(right, 0, HIGH), at(left, 0, HIGH)];
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(corners.flatMap(corner => corner.toArray()), 3));
  geometry.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}
