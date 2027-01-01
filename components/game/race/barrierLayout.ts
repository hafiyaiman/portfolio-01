import { Vector3 } from "three";
import { CLIMB_LENGTH, climbFrame, climbSurfaceAt } from "../environment/climb.ts";
import { outsideSideRoads } from "../environment/sideRoads.ts";
import { lowerWallAt, medianAt, plazaExtra, WALL } from "../environment/toll.ts";
import { loopFrames, nearestLoopPoint, RAIL_OFFSET, ROAD_WIDTH, roadSurfaceHeightAt } from "../environment/track.ts";
import { directionOf, type RaceRouteId } from "../multiplayer/raceRoutes.ts";

function climbPoint(distance: number, offset: number) {
  const { point, right } = climbFrame(distance);
  point.addScaledVector(right, offset);
  point.y = climbSurfaceAt(distance, point.x, point.z);
  return point;
}

export function raceBarriers(route: RaceRouteId) {
  const panels: { center: Vector3; yaw: number; tilt: number; length: number }[] = [];
  function panel(a: Vector3, b: Vector3) {
    const delta = b.clone().sub(a);
    panels.push({
      center: a.clone().lerp(b, 0.5),
      yaw: Math.atan2(-delta.z, delta.x),
      tilt: Math.atan2(delta.y, Math.hypot(delta.x, delta.z)),
      length: delta.length() + 0.08,
    });
  }
  function across(distance: number, from: number, to: number) {
    const count = Math.ceil(Math.abs(to - from) / 2);
    const at = (i: number) => climbPoint(distance, from + (to - from) * i / count);
    for (let i = 0; i < count; i++) panel(at(i), at(i + 1));
  }

  if (route === "loop") {
    // Close the climb just beyond the fork where the two roads separate.
    across(CLIMB_LENGTH - 25, -7, 7);
    // Continue the guardrail through every opening onto resort roads and parking.
    for (const side of [-1, 1]) {
      let last: Vector3 | undefined;
      for (const { point, right } of loopFrames) {
        const edge = point.clone().addScaledVector(right, side * RAIL_OFFSET);
        if (last && outsideSideRoads(edge.x, edge.z) < 4) {
          // On the inside of a hairpin the offset can fold back onto the asphalt.
          const clear = [last, edge].every(p => nearestLoopPoint(p.x, p.z).away > ROAD_WIDTH / 2 + 0.3);
          if (clear) {
            last.y = roadSurfaceHeightAt(last.x, last.z);
            edge.y = roadSurfaceHeightAt(edge.x, edge.z);
            panel(last, edge);
          }
        }
        last = edge;
      }
    }
  } else {
    const direction = directionOf(route);
    const wall = direction === 1 ? medianAt : lowerWallAt;
    // Close the opposite carriageway at the split and the U-turns along it.
    const split = direction === 1 ? WALL.from : WALL.to;
    across(split, wall(split), -direction * (ROAD_WIDTH / 2 + plazaExtra(split, -direction) + 1));
    for (const gap of WALL.gaps) {
      for (let d = gap - WALL.gap / 2; d < gap + WALL.gap / 2; d += 2) {
        panel(climbPoint(d, wall(d)), climbPoint(d + 2, wall(d + 2)));
      }
    }
  }
  return panels;
}
