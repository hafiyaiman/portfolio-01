import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { CLIMB_LENGTH, climbFrame } from './climb.ts';
import { ROUTE_INFO } from './gentingRoute.mjs';
import { ROAD_LENGTH, roadCurve } from './track.ts';

const METRES = Math.PI / 180 * 6371000, { lat, lon } = ROUTE_INFO.origin;
/** Metres east and north of the loop's start, straight from a map, without the project's own conversion. */
const onMap = ([la, lo]) => [(lo - lon) * METRES * Math.cos(lat * Math.PI / 180), (la - lat) * METRES];

/** Turn to the right in radians, piece by piece, of a line of [east, north]. */
function turns(line, pieces) {
  const lengths = [0];
  for (let i = 1; i < line.length; i++) lengths.push(lengths[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  let at = 0;
  const points = Array.from({ length: pieces + 1 }, (_, k) => {
    const want = lengths.at(-1) * k / pieces;
    while (at < line.length - 2 && lengths[at + 1] < want) at++;
    const t = (want - lengths[at]) / (lengths[at + 1] - lengths[at] || 1);
    return [0, 1].map(axis => line[at][axis] + t * (line[at + 1][axis] - line[at][axis]));
  });
  const heading = points.slice(1).map((p, i) => Math.atan2(p[0] - points[i][0], p[1] - points[i][1]));
  return heading.slice(1).map((h, i) => Math.atan2(Math.sin(h - heading[i]), Math.cos(h - heading[i])));
}

/** Turn to the right on the screen of someone driving along a road of the game. */
function drivenTurns(at, length, pieces) {
  const step = length / pieces, camera = new PerspectiveCamera(60, 1.6, 0.1, 9000);
  const points = Array.from({ length: pieces + 1 }, (_, k) => at(k * step));
  return points.slice(1, -1).map((p, i) => {
    camera.position.copy(p);
    camera.lookAt(p.clone().multiplyScalar(2).sub(points[i]));
    camera.updateMatrixWorld();
    const ahead = points[i + 2].clone().applyMatrix4(camera.matrixWorldInverse);
    return Math.atan2(ahead.x, -ahead.z);
  });
}

function agreement(a, b) {
  const dot = (p, q) => p.reduce((sum, value, i) => sum + value * q[i], 0);
  return dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
}

test('every bend of the climb goes the way it does on the real road', () => {
  const { road } = JSON.parse(fs.readFileSync('scripts/data/climb-map.json', 'utf8'));
  const real = turns(road.map(onMap), 300), driven = drivenTurns(d => climbFrame(d).point.setY(0), CLIMB_LENGTH, 300);
  assert.ok(agreement(real, driven) > 0.9, `${agreement(real, driven)}`);
});

test('every bend of the loop goes the way it does on the recorded drive', () => {
  const track = [...fs.readFileSync('public/maps/genting-source.gpx', 'utf8').matchAll(/<trkpt lat="([\d.]+)" lon="([\d.]+)"/g)].map(m => onMap([+m[1], +m[2]]));
  assert.ok(track.length > 100);
  const real = turns(track, 200), driven = drivenTurns(s => roadCurve.getPointAt(s / ROAD_LENGTH).setY(0), ROAD_LENGTH, 200);
  assert.ok(agreement(real, driven) > 0.8, `${agreement(real, driven)}`);
});

test('facing north, east is on the right', () => {
  const at = (east, north) => climbFrame(0).point.clone().setY(0).add(new Vector3(east, 0, -north)), camera = new PerspectiveCamera();
  camera.position.copy(at(0, 0));
  camera.lookAt(at(0, 100));
  camera.updateMatrixWorld();
  assert.ok(at(20, 100).project(camera).x > 0);
});
