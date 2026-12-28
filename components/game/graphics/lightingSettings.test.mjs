import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Color, Matrix4, Vector3 } from 'three';
import { coversOf, GRID, readHeights } from '../../../scripts/build-ridgelines.mjs';
import { readGround } from '../../../scripts/climb/ground.mjs';
import { CLIMB_LENGTH, climbFrame, climbSurfaceAt } from '../environment/climb.ts';
import { isBesideRoads, ROUTE_LENGTH, routeFrame } from '../environment/route.ts';
import { ROAD_LENGTH, ROAD_WIDTH, ROUTE_INFO, isRoadsidePosition, roadFrame, roadSurfaceHeightAt } from '../environment/track.ts';
import { PRESETS } from './quality.ts';
import {
  EFFECTS, GROUND_LIGHT, REFLECTIONS, SHADOWS, SKY, SKY_LIGHT, SUN_DIRECTION, WISPS,
  airAt, cameraFar, createAir, createFaceSchedule, createRidgeCull, createRidgeOrder, RIDGE_MOVE, RIDGE_RISE, decodeRidges, fogDensity, noisePixels, pavementHeightAt, placeBlob, skyPixels, snapToTexel,
} from './lightingSettings.ts';

/** Only kabus, 0 to 1. */
const misty = mist => ({ cloud: 0, rain: 0, wet: 0, storm: 0, haze: 0, mist });
const VIEW_DISTANCES = [250, 400, 650, 1100, 1800];
const scenery = name => fs.readFileSync(new URL(`../../../public/maps/genting/scenery/${name}`, import.meta.url));
const bytes = scenery('ridges.bin'), ridges = decodeRidges(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
const wisps = JSON.parse(scenery('wisps.json'));
const heightAt = await readHeights(), ground = await readGround();

test('fog hides an object at every view distance, and the camera sees past it', () => {
  for (const distance of VIEW_DISTANCES) {
    const hidden = 1 - Math.exp(-((fogDensity(distance) * distance) ** 2));
    assert.ok(hidden >= 0.97 && hidden <= 0.99, `${distance} m hides ${hidden}`);
    assert.equal(cameraFar(distance), distance + 100);
  }
});

test('the tables hold exactly the menu options, with the planned values', () => {
  assert.deepEqual(SHADOWS, {
    off: { method: 'none' },
    basic: { method: 'blob' },
    medium: { method: 'sun', mapSize: 1024, radius: 35 },
    high: { method: 'sun', mapSize: 2048, radius: 70 },
    ultra: { method: 'sun', mapSize: 4096, radius: 120 },
  });
  assert.deepEqual(REFLECTIONS, {
    static: null,
    basic: { size: 64, everyFrames: 4 },
    medium: { size: 128, everyFrames: 2 },
    high: { size: 256, everyFrames: 1 },
  });
  assert.deepEqual(EFFECTS, {
    low: { smokeParticles: 48, rainDrops: 1600 },
    medium: { smokeParticles: 100, rainDrops: 3200 },
    high: { smokeParticles: 160, rainDrops: 8000 },
  });
  for (const preset of Object.values(PRESETS)) {
    assert.ok(preset.shadows in SHADOWS);
    assert.ok(preset.reflections in REFLECTIONS);
    assert.ok(preset.effects in EFFECTS);
  }
});

test('the shadow camera moves only in whole texels and stays on the car', () => {
  const texel = 70 / 1024;
  const toLight = new Matrix4().lookAt(SUN_DIRECTION, new Vector3(), new Vector3(0, 1, 0)).invert();
  const inTexels = p => p.clone().applyMatrix4(toLight).divideScalar(texel);
  const start = new Vector3(812.3, 240.7, -1933.9);
  const origin = inTexels(snapToTexel(start, texel, new Vector3()));
  let moved = 0;
  for (let i = 0; i < 400; i++) {
    const car = start.clone().add(new Vector3(i * 0.013, i * 0.002, i * -0.009));
    const snapped = snapToTexel(car, texel, new Vector3());
    assert.ok(snapped.distanceTo(car) <= texel, 'snapped away from the car');
    const step = inTexels(snapped).sub(origin);
    for (const axis of ['x', 'y'])
      assert.ok(Math.abs(step[axis] - Math.round(step[axis])) < 1e-5, `${axis} moved ${step[axis]} texels`);
    moved = Math.max(moved, Math.abs(step.x), Math.abs(step.y));
  }
  assert.ok(moved > 10, 'the camera should follow the car');
});

test('one cube face renders per scheduled frame and filtering follows each full cube', () => {
  for (const every of [1, 2, 4]) {
    const next = createFaceSchedule(every);
    const steps = Array.from({ length: every * 18 }, () => ({ ...next() }));
    assert.deepEqual(steps.map(s => s.face).filter(face => face !== null),
      [0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5]);
    steps.forEach((step, i) => {
      assert.equal(step.face !== null, i % every === 0);
      assert.equal(step.filter, steps[i - 1]?.face === 5, `every ${every}, frame ${i}`);
    });
  }
});

const blob = () => ({ point: new Vector3(), normal: new Vector3() });
const slope = (x, z) => 100 + 0.1 * z + 0.05 * x;

test('the blob shadow lies on a sloping road under the car', () => {
  const out = blob();
  const opacity = placeBlob(out, new Vector3(20, slope(20, 40) + 0.47, 40), new Vector3(0, 1, 0), 4, slope, 0.47);
  assert.equal(opacity, 1);
  assert.ok(Math.abs(out.point.y - slope(20, 40)) < 1e-9);
  assert.ok(out.normal.distanceTo(new Vector3(-0.05, 1, -0.1).normalize()) < 1e-6);
});

test('the blob shadow stays on the road and fades while the car is airborne', () => {
  const at = height => {
    const out = blob();
    const opacity = placeBlob(out, new Vector3(0, 100.47 + height, 0), new Vector3(0, 1, 0), 0, slope, 0.47);
    if (opacity > 0) assert.ok(Math.abs(out.point.y - 100) < 1e-9);
    return opacity;
  };
  assert.equal(at(0), 1);
  assert.ok(at(0.5) < 1 && at(0.5) > at(1));
  assert.equal(at(3), 0);
  assert.equal(at(-5), 0, 'hidden when the road is overhead');
});

test('off the road the blob shadow uses the ground the wheels touch', () => {
  const up = new Vector3(0.2, 1, 0).normalize();
  const car = new Vector3(5, 90, 5);
  for (const height of [slope, () => NaN]) {
    const out = blob();
    assert.equal(placeBlob(out, car, up, 4, height, 0.47), 1);
    assert.ok(out.normal.distanceTo(up) < 1e-9);
    assert.ok(Math.abs(out.point.distanceTo(car) - 0.47) < 1e-9);
  }
  assert.equal(placeBlob(blob(), car, up, 0, () => NaN, 0.47), 0);
});

test('the generated sky is opaque, brighter above and brightest at the sun', () => {
  const width = 64, height = 32, pixels = skyPixels(width, height);
  assert.equal(pixels.length, width * height * 4);
  const light = (x, y) => pixels[(y * width + x) * 4] + pixels[(y * width + x) * 4 + 1] + pixels[(y * width + x) * 4 + 2];
  let best = [0, 0];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    assert.equal(pixels[(y * width + x) * 4 + 3], 255);
    if (light(x, y) > light(...best)) best = [x, y];
  }
  assert.ok(light(0, height - 1) > light(0, 0), 'row 0 is the ground in an equirectangular DataTexture');
  const u = (best[0] + 0.5) / width, v = (best[1] + 0.5) / height;
  const elevation = (v - 0.5) * Math.PI, azimuth = (u - 0.5) * 2 * Math.PI;
  const direction = new Vector3(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation));
  assert.ok(direction.dot(SUN_DIRECTION) > 0.98);
});

test('haze thickens and pales steadily with altitude and always hides the end of the view', () => {
  for (const distance of VIEW_DISTANCES) {
    let last = airAt(-10, distance, createAir());
    assert.equal(last.haze.getHexString(), SKY.hazeLow.slice(1));
    for (let y = 0; y <= 450; y += 10) {
      const air = airAt(y, distance, createAir());
      assert.ok(air.density >= last.density && air.haze.r >= last.haze.r);
      assert.ok(air.density - last.density < 0.0002, 'no sudden change');
      assert.ok(Math.exp(-((air.density * distance) ** 2)) <= 0.021);
      last = air;
    }
    assert.ok(last.density > fogDensity(distance));
    assert.equal(last.haze.getHexString(), SKY.hazeHigh.slice(1));
  }
});

test('the next corner stays readable at the highest point on every preset, through the wisps too', () => {
  const stops = Array.from({ length: 1000 }, (_, i) => roadFrame(i / 1000));
  const top = stops.reduce((best, stop) => stop.point.y > best.point.y ? stop : best);
  const places = Array.from({ length: 400 }, (_, i) => i / 400 * CLIMB_LENGTH);
  const eyes = [{ ...top, to: null }, ...places.map(d => ({ point: routeFrame(d).point, to: routeFrame(d + 120).point }))];
  const rows = Array.from({ length: wisps.length / 6 }, (_, i) => wisps.slice(i * 6, i * 6 + 6));
  const throughWisps = (eye, share) => {
    // The densest possible reading of each wisp that the sight line crosses.
    let clear = 1;
    const end = eye.to ?? eye.point.clone().addScaledVector(eye.tangent, 120), reach = end.clone().sub(eye.point);
    for (const [x, y, z, width, height, strength] of rows.slice(0, Math.ceil(share * rows.length))) {
      const along = Math.max(0, Math.min(1, ((x - eye.point.x) * reach.x + (z - eye.point.z) * reach.z) / reach.lengthSq()));
      const at = eye.point.clone().lerp(end, along);
      const aside = 2 * Math.max(0, Math.hypot(x - at.x, z - at.z) - 4) / width, above = 2 * (at.y + 2 - y) / height;
      clear *= 1 - 0.62 * strength * Math.min(1, 0.35 + Math.max(0, y) / 420) * Math.max(0, 1 - aside ** 2 - above ** 2) ** 2;
    }
    return clear;
  };
  for (const [name, { viewDistance, effects }] of Object.entries(PRESETS)) {
    for (const eye of eyes) {
      const { density } = airAt(eye.point.y, viewDistance, createAir());
      const contrast = Math.exp(-((density * 120) ** 2)) * throughWisps(eye, WISPS[effects]);
      assert.ok(contrast >= 0.35, `${name} keeps ${contrast} at y ${eye.point.y}`);
    }
  }
});

test('kabus thickens the air without ever hiding the next corner, and thins it on a clear day', () => {
  for (const [name, { viewDistance }] of Object.entries(PRESETS)) for (let y = -593; y <= 450; y += 60) {
    let last = airAt(y, viewDistance, createAir(), misty(0));
    for (let kabus = 0.02; kabus <= 1; kabus += 0.02) {
      const air = airAt(y, viewDistance, createAir(), misty(kabus));
      assert.ok(air.density >= last.density && air.density - last.density < 0.0006, `${name} ${y} ${kabus}`);
      assert.ok(air.sun <= last.sun && air.clarity <= last.clarity);
      last = air;
    }
    assert.ok(Math.exp(-((last.density * 120) ** 2)) > 0.12, `${name}: road at 120 m`);
    assert.ok(Math.exp(-((last.density * 180) ** 2)) < 0.03, `${name}: nothing at 180 m`);
  }
  const today = airAt(429, 1800, createAir()), dry = airAt(429, 1800, createAir(), misty(0));
  assert.ok(dry.density < today.density * 0.6, 'the top opens up');
});

test('without weather the air is exactly the one of before', () => {
  assert.deepEqual(airAt(300, 650, createAir(), null), airAt(300, 650, createAir()));
  assert.equal(airAt(300, 650, createAir()).wisps, 1);
});

test('the height data agrees with the surveyed road', () => {
  let sum = 0, worst = 0;
  for (let i = 0; i < 100; i++) {
    const { x, y, z } = roadFrame(i / 100).point, error = heightAt(x, z) - y;
    sum += error / 100;
    worst = Math.max(worst, Math.abs(error));
  }
  assert.ok(Math.abs(sum) < 8, `mean ${sum}`);
  assert.ok(worst < 60, `worst ${worst}`);
  assert.equal(ROUTE_INFO.origin.lat, 3.410412);
});

test('the ridges stand where the height data has them, and just under the streamed ground', () => {
  const { positions, light } = ridges, covers = coversOf(ground), roads = Array.from({ length: 60 }, (_, i) => routeFrame(i / 60 * ROUTE_LENGTH).point);
  let real = 0, covered = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.subarray(i, i + 3);
    if (covers(x, z)) {
      covered++;
      const under = ground.heightAt(x, z) - y;
      assert.ok(under >= 4.4 && under <= 5.6, `${x}, ${z} is ${under} m under the ground`);
    } else if (roads.every(p => Math.hypot(p.x - x, p.z - z) > 5000)) {
      real++;
      assert.ok(Math.abs(y - heightAt(x, z)) <= 0.51);
    }
  }
  assert.ok(real > 4000 && covered > 300, `${real} and ${covered} points`);
  assert.equal(light.length, positions.length / 3);
  for (const eye of roads) for (let a = 0; a < 8; a++) {
    const x = eye.x + Math.cos(a) * 35000, z = eye.z + Math.sin(a) * 35000;
    assert.ok(Math.abs(x) <= -GRID.left && z >= GRID.bottom, 'land reaches 35 km from every place on the route');
  }
});

/** Largest and usual error of the drawn skyline in degrees, from seven places. */
function skylineErrors(triangles) {
  const { positions } = ridges, { left, bottom, step, size } = GRID, mesh = new Float32Array(size * size).fill(NaN);
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => positions.subarray(triangles[t + k] * 3, triangles[t + k] * 3 + 3));
    const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]), grid = (value, from) => Math.round((value - from) / step);
    for (let i = grid(Math.min(a[0], b[0], c[0]), left); i <= grid(Math.max(a[0], b[0], c[0]), left); i++)
      for (let j = grid(Math.min(a[2], b[2], c[2]), bottom); j <= grid(Math.max(a[2], b[2], c[2]), bottom); j++) {
        const x = left + i * step, z = bottom + j * step;
        const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / det, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / det;
        if (u > -1e-6 && v > -1e-6 && u + v < 1.000001) mesh[j * size + i] = a[1] * u + b[1] * v + c[1] * (1 - u - v);
      }
  }
  assert.ok(mesh.every(Number.isFinite), 'the mesh has no hole');
  const errors = [], stops = Array.from({ length: 60 }, (_, i) => routeFrame(i / 60 * ROUTE_LENGTH).point);
  for (const d of [60, 3000, 5500, 8400, 11000, CLIMB_LENGTH + 2500, CLIMB_LENGTH + 5000]) {
    const eye = routeFrame(d).point;
    for (let a = 0; a < 360; a += 3) {
      let drawn = -90, real = -90;
      // Closer land follows the streamed ground instead.
      for (let r = 4500; r < 34000; r += 60) {
        const x = eye.x + Math.sin(a * Math.PI / 180) * r, z = eye.z + Math.cos(a * Math.PI / 180) * r, u = (x - left) / step, v = (z - bottom) / step;
        const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, at = j * size + i;
        if (r < 13000 && stops.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 3100 ** 2)) continue;
        const y = (mesh[at] * (1 - s) + mesh[at + 1] * s) * (1 - t) + (mesh[at + size] * (1 - s) + mesh[at + size + 1] * s) * t;
        const angle = height => Math.atan((height - eye.y - 3) / r) * 180 / Math.PI;
        drawn = Math.max(drawn, angle(y));
        real = Math.max(real, angle(heightAt(x, z)));
      }
      errors.push(Math.abs(drawn - real));
    }
  }
  errors.sort((a, b) => a - b);
  return { usual: errors[Math.floor(errors.length * 0.95)], worst: errors.at(-1) };
}

test('from every part of the route the skyline matches the height data', () => {
  const { usual, worst } = skylineErrors(ridges.triangles);
  assert.ok(usual < 0.3 && worst < 0.6, `95% within ${usual}, worst ${worst} degrees`);
});

test('the short views get a lighter sheet with nearly the same skyline', () => {
  assert.ok(ridges.coarse.length < ridges.triangles.length * 0.5, `${ridges.coarse.length / 3} triangles`);
  assert.ok(ridges.coarse.every(v => v < ridges.positions.length / 3));
  const { usual, worst } = skylineErrors(ridges.coarse);
  assert.ok(usual < 0.6 && worst < 1.2, `95% within ${usual}, worst ${worst} degrees`);
});

test('only ridges that face away until the next check are left out', () => {
  for (const triangles of [ridges.triangles, ridges.coarse]) {
    const cull = createRidgeCull({ ...ridges, triangles }), shown = new Uint8Array(triangles.length / 3), order = createRidgeOrder({ ...ridges, triangles });
    const corner = [0, 1, 2].map(() => new Vector3()), normal = new Vector3(), eye = new Vector3();
    for (const d of [60, 8250, CLIMB_LENGTH, CLIMB_LENGTH + 1800, CLIMB_LENGTH + 5000]) {
      const { point } = routeFrame(d), count = cull(point.x, point.y + 4, point.z, shown), out = order(point.x, point.z, new Uint16Array(triangles.length), shown);
      assert.equal(count, shown.reduce((a, b) => a + b));
      assert.ok(count < shown.length * 0.66, `${d} m draws ${count} of ${shown.length}`);
      const drawn = new Set(Array.from({ length: count }, (_, t) => out.subarray(t * 3, t * 3 + 3).join()));
      assert.equal(drawn.size, count);
      for (let t = 0; t < shown.length; t++) {
        assert.equal(drawn.has(triangles.subarray(t * 3, t * 3 + 3).join()), shown[t] === 1);
        if (shown[t]) continue;
        corner.forEach((c, k) => c.fromArray(ridges.positions, triangles[t * 3 + k] * 3));
        normal.crossVectors(corner[1].clone().sub(corner[0]), corner[2].clone().sub(corner[0]));
        for (let a = 0; a < 8; a++) for (const rise of [-RIDGE_RISE, RIDGE_RISE]) {
          eye.set(point.x + Math.cos(a * Math.PI / 4) * RIDGE_MOVE, point.y + 4 + rise, point.z + Math.sin(a * Math.PI / 4) * RIDGE_MOVE);
          assert.ok(eye.sub(corner[0]).dot(normal) < 0, `triangle ${t} would show at ${d} m`);
        }
      }
    }
  }
});

test('the ridges are one closed sheet that faces up', () => {
  assert.ok(ridges.triangles.length / 3 < 30000);
  for (const triangles of [ridges.triangles, ridges.coarse]) {
    const { positions } = ridges, edges = new Map();
    for (let t = 0; t < triangles.length; t += 3) {
      const [a, b, c] = triangles.subarray(t, t + 3), at = (v, axis) => positions[v * 3 + axis];
      assert.ok((at(b, 2) - at(a, 2)) * (at(c, 0) - at(a, 0)) - (at(b, 0) - at(a, 0)) * (at(c, 2) - at(a, 2)) > 0);
      for (const [from, to] of [[a, b], [b, c], [c, a]]) edges.set(from * 65536 + to, true);
    }
    const { left, bottom, step, size } = GRID, far = [left, left + (size - 1) * step, bottom, bottom + (size - 1) * step];
    for (const key of edges.keys()) {
      const from = Math.floor(key / 65536), to = key % 65536;
      if (edges.has(to * 65536 + from)) continue;
      const on = v => far.map((limit, k) => positions[v * 3 + (k < 2 ? 0 : 2)] === limit);
      assert.ok(on(from).some((yes, k) => yes && on(to)[k]), 'a crack inside the land');
    }
  }
});

test('ridges are painted from far to near from wherever the car is', () => {
  const order = createRidgeOrder(ridges), { positions, triangles } = ridges, out = new Uint16Array(triangles.length);
  const names = list => new Set(Array.from({ length: list.length / 3 }, (_, t) => list.subarray(t * 3, t * 3 + 3).join())), all = names(triangles);
  for (const d of [0, 8400, CLIMB_LENGTH, CLIMB_LENGTH + 5000]) {
    const { x, z } = routeFrame(d).point;
    order(x, z, out);
    let last = Infinity;
    for (let t = 0; t < out.length; t += 3) {
      const middle = axis => (positions[out[t] * 3 + axis] + positions[out[t + 1] * 3 + axis] + positions[out[t + 2] * 3 + axis]) / 3;
      const away = Math.hypot(middle(0) - x, middle(2) - z);
      assert.ok(away <= Math.max(75, last * 1.005));
      last = Math.min(last, away);
    }
    assert.deepEqual(names(out), all);
  }
});

test('streamed ground covers everything nearer than the backdrop starts', () => {
  const covers = coversOf(ground);
  for (let d = 0; d < ROUTE_LENGTH; d += 60) {
    const { x, z } = routeFrame(d).point;
    for (let a = 0; a < 2 * Math.PI; a += 0.1) assert.ok(covers(x + Math.cos(a) * 600, z + Math.sin(a) * 600), `${d} m`);
  }
});

test('the cloud sea lies far below the car everywhere, and where it was on the loop', () => {
  let last = null;
  for (let d = 0; d < ROUTE_LENGTH; d += 20) {
    const { y } = routeFrame(d).point, { sea } = airAt(y, 1100, createAir());
    assert.ok(sea <= y - 375, `${d} m: road at ${y}, clouds at ${sea}`);
    if (d >= CLIMB_LENGTH) assert.equal(sea, -390);
    if (last !== null) assert.ok(Math.abs(sea - last) < 3);
    last = sea;
  }
});

test('Sempah has the clearest and warmest air of the whole route', () => {
  for (const distance of VIEW_DISTANCES) {
    const warmth = air => air.sunColor.r / air.sunColor.b, blue = color => color.b / color.r;
    let last = airAt(-593, distance, createAir());
    for (let y = -590; y <= 450; y += 10) {
      const air = airAt(y, distance, createAir());
      assert.ok(air.density >= last.density && air.density - last.density < 0.0002);
      assert.ok(air.clarity <= last.clarity && air.sun <= last.sun && warmth(air) <= warmth(last) + 1e-9);
      assert.ok(air.haze.r >= last.haze.r - 1e-9 && blue(air.zenith) <= blue(last.zenith) + 1e-9);
      assert.ok(Math.exp(-((air.density * distance) ** 2)) <= 0.021);
      last = air;
    }
  }
  const clear = y => Math.exp(-((airAt(y, 1800, createAir()).density * 800) ** 2));
  assert.ok(clear(-593) > clear(-10) + 0.05, 'the mist already thickens on the climb');
});

test('the blob shadow finds the pavement of the climb, the join and the loop', () => {
  for (let d = 5; d < CLIMB_LENGTH; d += 41) for (const offset of [-5.5, 0, 5.5]) {
    const { point, right } = climbFrame(d), x = point.x + right.x * offset, z = point.z + right.z * offset;
    assert.ok(Math.abs(pavementHeightAt(x, z) - climbSurfaceAt(d, x, z)) < 0.12, `${d} m, ${offset}: ${pavementHeightAt(x, z)}`);
  }
  for (let s = 0; s < ROAD_LENGTH; s += 97) {
    const { x, z } = roadFrame(s / ROAD_LENGTH).point;
    assert.ok(Math.abs(pavementHeightAt(x, z) - roadSurfaceHeightAt(x, z)) < 0.02, `loop ${s} m`);
  }
  assert.ok(Number.isNaN(pavementHeightAt(-3000, -3000)));
});

test('mist wisps stand clear of the pavement and along the whole road', () => {
  const near = new Set();
  for (let i = 0; i < wisps.length; i += 6) {
    const p = new Vector3().fromArray(wisps, i);
    assert.ok(isRoadsidePosition(p, ROAD_WIDTH / 2 + 2.9) && isBesideRoads(p.x, p.z, 2.9));
    if (i < wisps.length / 2) near.add(`${Math.round(p.x / 200)}:${Math.round(p.z / 200)}`);
  }
  const missing = Array.from({ length: 100 }, (_, i) => routeFrame(i / 100 * ROUTE_LENGTH).point).filter(({ x, z }) =>
    ![-1, 0, 1].some(dx => [-1, 0, 1].some(dz => near.has(`${Math.round(x / 200) + dx}:${Math.round(z / 200) + dz}`))));
  assert.ok(missing.length <= 4, `${missing.length} stretches without mist at Medium`);
  assert.equal(WISPS.low, 0);
  assert.ok(ROAD_LENGTH > 10000);
});

test('light keeps white walls below clipping and warm on the sunlit side', () => {
  const sky = new Color(SKY_LIGHT), ground = new Color(GROUND_LIGHT);
  const fit = v => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  for (const altitude of [-593, -300, -10, 220, 450]) {
    const air = airAt(altitude, 1100, createAir());
    for (const normal of [new Vector3(0, 1, 0), new Vector3(SUN_DIRECTION.x, 0, SUN_DIRECTION.z).normalize(), SUN_DIRECTION]) {
      const light = ground.clone().lerp(sky, normal.y / 2 + 0.5).multiplyScalar(air.fill)
        .add(air.sunColor.clone().multiplyScalar(air.sun * Math.max(0, normal.dot(SUN_DIRECTION))));
      const shown = [light.r, light.g, light.b].map(c => fit(c * 0.85 / Math.PI / 0.6) ** (1 / 2.2));
      assert.ok(Math.max(...shown) < 0.96, `${altitude} m shows ${shown}`);
    }
    assert.ok(air.sunColor.r > air.sunColor.b);
  }
});

test('the cloud noise repeats without a seam and is always the same', () => {
  const size = 64, a = noisePixels(size);
  assert.deepEqual(a, noisePixels(size));
  const step = (x0, x1) => {
    let sum = 0;
    for (let y = 0; y < size; y++) sum += Math.abs(a[(y * size + x0) * 4] - a[(y * size + x1) * 4]);
    return sum / size;
  };
  assert.ok(step(size - 1, 0) < 2.5 * step(30, 31) + 6);
});

test('the open sky turns from blue to pale at the resort', () => {
  const blueness = altitude => { const { zenith } = airAt(altitude, 1100, createAir()); return zenith.b / zenith.r; };
  assert.ok(blueness(0) > 3, `valley ${blueness(0)}`);
  assert.ok(blueness(447) < 1.7, `resort ${blueness(447)}`);
});

test('distant hills fade far more at the resort than in the valley', () => {
  const seen = altitude => Math.exp(-((airAt(altitude, 1100, createAir()).density * 400) ** 2));
  assert.ok(seen(0) > 0.55, `valley keeps ${seen(0)}`);
  assert.ok(seen(447) < 0.25, `resort keeps ${seen(447)}`);
});

test('the cloud noise is made once', () => {
  assert.equal(noisePixels(256), noisePixels(256));
});
