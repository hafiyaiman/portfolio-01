import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import sharp from 'sharp';
import { DataUtils, DoubleSide, MeshStandardMaterial, NoColorSpace, RepeatWrapping, ShaderChunk, ShaderLib, Texture, Vector3 } from 'three';
import { EDGE_LINE, LANE_WIDTH, nearestLoopPoint, ROAD_LENGTH, ROAD_WIDTH, roadCurve, roadFrame } from '../environment/track.ts';
import { configureGroundTexture, createWorldMaterials, disposeWorldMaterials, getRoadMap, GRIME, REPAIRS, ROAD_REACH, TRACKS } from './worldMaterials.ts';
import { bandAt, PLAZA, PLAZA_REACH, SPLIT, TOLL, WALL } from '../environment/toll.ts';
import { thickUniforms } from '../graphics/thickMist.ts';
import { CLIMB_LENGTH, climbFrame, TURNAROUND } from '../environment/climb.ts';

const library = () => Object.fromEntries(['Terrain', 'Verge', 'Pavement', 'Flat', 'Roadside'].map(name => [name, new MeshStandardMaterial({ name })]));

function compile(material) {
  const { vertexShader, fragmentShader } = ShaderLib.standard, shader = { uniforms: {}, vertexShader, fragmentShader };
  material.onBeforeCompile(shader);
  return shader;
}
const expand = source => source.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, name) => {
  assert.ok(ShaderChunk[name] !== undefined, `chunk ${name}`);
  return expand(ShaderChunk[name]);
});

/** Bilinear read of the road map through its tile index, as the shader does it. Also returns the unfiltered third channel. */
function readRoad(x, z) {
  const { texture, area, grid } = getRoadMap(), { data, width } = texture.image;
  const value = (u, v, channel) => DataUtils.fromHalfFloat(data[(v * width + u) * 4 + channel]);
  const u = (x - area.x) * area.z, v = (z - area.y) * area.z, column = Math.floor(u / 16), row = Math.floor(v / 16), entry = row * grid.x + column;
  if (column < 0 || row < 0 || column >= grid.x || row >= grid.y || value(entry % width, Math.floor(entry / width), 0) < 0) return Object.assign([ROAD_REACH, 0, 0, ROAD_REACH], { raw: 0 });
  const px = value(entry % width, Math.floor(entry / width), 0) + u - column * 16, pz = value(entry % width, Math.floor(entry / width), 1) + v - row * 16;
  const i = Math.floor(px - 0.5), j = Math.floor(pz - 0.5), s = px - 0.5 - i, t = pz - 0.5 - j;
  const read = [0, 1, 2, 3].map(channel => (value(i, j, channel) * (1 - s) + value(i + 1, j, channel) * s) * (1 - t)
    + (value(i, j + 1, channel) * (1 - s) + value(i + 1, j + 1, channel) * s) * t);
  return Object.assign(read, { raw: value(Math.floor(px), Math.floor(pz), 2) });
}

test('replaces only the ground materials', () => {
  const source = library(), materials = createWorldMaterials(source, new Texture());
  for (const name of ['Terrain', 'Verge', 'Pavement', 'Flat']) {
    assert.notEqual(materials[name], source[name]);
    assert.equal(materials[name].name, name);
    assert.equal(materials[name].map, null);
  }
  assert.equal(materials.Verge.side, DoubleSide);
  assert.equal(materials.Roadside, source.Roadside);
  assert.equal(new Set(['Terrain', 'Verge', 'Pavement', 'Flat', 'Ground'].map(name => materials[name].customProgramCacheKey())).size, 5);
  assert.deepEqual(Object.keys(createWorldMaterials({ Roadside: source.Roadside }, new Texture())), ['Roadside']);
});

test('every shader is complete and samples at most six textures', () => {
  const ground = new Texture(), materials = createWorldMaterials(library(), ground);
  for (const name of ['Terrain', 'Verge', 'Pavement', 'Flat']) {
    const shader = compile(materials[name]);
    assert.equal(shader.uniforms.groundMap.value, ground);
    const vertex = expand(shader.vertexShader), fragment = expand(shader.fragmentShader);
    for (const [source, original] of [[vertex, ShaderLib.standard.vertexShader], [fragment, ShaderLib.standard.fragmentShader]]) {
      const open = (text, [a, b]) => text.split(a).length - text.split(b).length;
      for (const pair of ['{}', '()']) assert.equal(open(source, pair), open(expand(original), pair));
      assert.doesNotMatch(source, /undefined|NaN|\[object/);
    }
    for (const varying of ['vGroundPosition', 'vGroundNormal', 'vGroundTone']) {
      assert.match(vertex, new RegExp(`${varying} = `));
      assert.match(fragment, new RegExp(`varying vec\\d ${varying};`));
    }
    const order = ['vec4 ground = groundColor(', 'roughnessFactor *= groundSurface.x', 'vec3 groundDx', 'RE_Direct( directLight'].map(text => fragment.indexOf(text));
    assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), `${name} order ${order}`);
    assert.ok(shader.fragmentShader.split(/= (?:groundTexel|roadTexel)\(/).length - 1 <= 6);
  }
});

test('no macro renames a word of the three.js shader', () => {
  // A macro named groundColor once broke the hemisphere light, which has a field of that name.
  const materials = createWorldMaterials(library(), new Texture()), original = expand(ShaderLib.standard.fragmentShader);
  // Plain shading puts other light functions behind the RE_ macros, which three.js made for that.
  for (const name of ['Terrain', 'Verge', 'Pavement', 'Flat', 'Ground']) {
    const macros = [...Object.keys(materials[name].defines), ...Array.from(compile(materials[name]).fragmentShader.matchAll(/#define (\w+)/g), m => m[1])];
    for (const macro of macros) if (macro !== 'STANDARD' && !ShaderLib.standard.fragmentShader.includes(`#define ${macro}`) && !/^RE_/.test(macro)) assert.doesNotMatch(original, new RegExp(`\\b${macro}\\b`), macro);
  }
});

test('fails loudly when three.js changes its shader', () => {
  const { Terrain } = createWorldMaterials(library(), new Texture());
  assert.throws(() => Terrain.onBeforeCompile({ uniforms: {}, vertexShader: '', fragmentShader: '' }), /marker/);
});

test('the road map follows both lanes', () => {
  let wrong = 0, count = 0;
  for (let s = 4; s < ROAD_LENGTH; s += 37) {
    const { point, right } = roadFrame(s / ROAD_LENGTH);
    for (const offset of [-5.8, -1.75, 0, 1.75, 5.8]) {
      const p = point.clone().addScaledVector(right, offset), read = readRoad(p.x, p.z);
      count++;
      if (Math.abs(read[0] - offset) > 0.35) wrong++;
    }
  }
  assert.ok(wrong / count < 0.02, `${wrong} of ${count} readings are off`);
});

test('distance along the road is continuous and beyond reach is plain ground', () => {
  for (let s = 10; s < ROAD_LENGTH - 10; s += 23) {
    const p = roadCurve.getPointAt(s / ROAD_LENGTH), along = readRoad(p.x, p.z)[1];
    const fold = Math.floor(s / 100), rest = s - fold * 100 - 50;
    if (Math.abs(rest) < 46) assert.ok(Math.abs(along - (fold % 2 ? -rest : rest)) < 0.5, `${s}: ${along}`);
  }
  const { area } = getRoadMap(), corner = new Vector3(area.x + 5, 0, area.y + 5);
  assert.equal(readRoad(corner.x, corner.z)[3], ROAD_REACH);
});

test('beside the wall both ways have the same two lanes, also where two legs run side by side', () => {
  const offBy = (from, to, step) => {
    let wrong = 0, count = 0;
    for (let d = from; d < to; d += step) {
      const { point, right } = climbFrame(d);
      for (const lane of [-1.75, 0, 1.75, 4, 5.9]) for (const side of [1, -1]) {
        const offset = side * (SPLIT + lane) - (side < 0 ? bandAt(d) : 0);
        const p = point.clone().addScaledVector(right, offset);
        if (nearestLoopPoint(p.x, p.z).away < 11) continue;
        const read = readRoad(p.x, p.z);
        count++;
        if (Math.abs(read[0] - lane) > 0.35 || Math.abs(read[3] - Math.abs(lane)) > (Math.abs(lane) < 3 ? 1.7 : 0.35)) wrong++;
      }
    }
    return wrong / count;
  };
  for (const [from, to] of [[90, PLAZA_REACH.from], [PLAZA_REACH.to, WALL.to - 60]]) assert.ok(offBy(from, to, 37) < 0.02, `climb from ${from}: ${offBy(from, to, 37)}`);
  for (const [from, to] of [[10860, 10970], [11160, 11250]]) assert.ok(offBy(from, to, 2) < 0.02, `legs from ${from}: ${offBy(from, to, 2)}`);
});

test('the lane pattern carries on from the climb into the loop', () => {
  for (let d = 40; d < CLIMB_LENGTH - 25; d += 23) {
    const { point } = climbFrame(d), read = readRoad(point.x, point.z), before = CLIMB_LENGTH - d, fold = Math.ceil(before / 100), rest = fold * 100 - before - 50;
    if (Math.abs(rest) < 46) assert.ok(Math.abs(read[1] - (fold % 2 ? -rest : rest)) < 0.6, `${d}: ${read[1]}`);
    assert.ok(read.raw >= 0 && read.raw < 128.95 && read.raw % 1 < 0.95);
  }
  for (const s of [0, 3, 8, 20]) {
    const p = roadCurve.getPointAt(s / ROAD_LENGTH);
    assert.ok(Math.abs(readRoad(p.x, p.z)[0]) < 1.2, `the loop owns its pavement at ${s} m`);
  }
});

test('the turning circle has its grime at its rim only', () => {
  const { point, tangent, right } = climbFrame(0);
  for (let angle = 0; angle < Math.PI; angle += 0.3) for (const radius of [2, 5, 7, 12, 15, TURNAROUND, 20]) {
    const p = point.clone().addScaledVector(right, Math.cos(angle) * radius).addScaledVector(tangent, -Math.sin(angle) * radius);
    const wanted = Math.max(0, radius - TURNAROUND + ROAD_WIDTH / 2), read = readRoad(p.x, p.z)[3];
    assert.ok(Math.abs(read - wanted) < 1.2, `${radius} m at ${angle}: ${read}`);
  }
});

test('the wide pavement of the toll has its grime at its edges only, and no wheel tracks beside the road', () => {
  for (const along of [-10, 0, 15]) {
    const { point, right } = climbFrame(TOLL.distance + along);
    for (let offset = PLAZA.right; offset <= PLAZA.left; offset += 1.5) {
      const p = point.clone().addScaledVector(right, offset), read = readRoad(p.x, p.z), inside = Math.min(offset - PLAZA.right, PLAZA.left - offset);
      if (inside > 3) assert.ok(read[3] < 4.4 && Math.abs(read[0]) < 4.4, `${offset} m aside: ${read}`);
      if (Math.abs(offset) > 5 && inside > 2) assert.ok(Math.abs(read[0]) > 3.1, `${offset} m aside: ${read}`);
    }
    for (const [edge, side] of [[PLAZA.left, 1], [PLAZA.downEdge, -1]]) {
      const p = point.clone().addScaledVector(right, edge + side * 4);
      assert.ok(Math.abs(readRoad(p.x, p.z)[3] - ROAD_WIDTH / 2 - 4) < 0.6);
    }
  }
});

test('tiles join without a seam, and the map is smaller than the plain map of the loop was', () => {
  const { texture, area } = getRoadMap(), size = 16 / area.z;
  let crossed = 0;
  for (let d = 100; d < CLIMB_LENGTH - 100; d += 1.5) {
    const { point: { x, z } } = climbFrame(d), edge = area.x + Math.round((x - area.x) / size) * size;
    if (Math.abs(edge - x) > 6) continue;
    crossed++;
    const [a, b] = [readRoad(edge - 0.001, z), readRoad(edge + 0.001, z)];
    for (const channel of [0, 1, 3]) assert.ok(Math.abs(a[channel] - b[channel]) < 0.05, `${d}: ${a} against ${b}`);
  }
  assert.ok(crossed > 500);
  assert.ok(texture.image.data.byteLength < 0.75 * 1024 * 1024 * 8, `${texture.image.data.byteLength} bytes`);
});

test('disposing frees the materials made here and nothing else', () => {
  const source = library(), ground = new Texture(), materials = createWorldMaterials(source, ground), freed = [];
  for (const [name, item] of [...Object.entries(materials), ['ground', ground], ['road', getRoadMap().texture]]) item.addEventListener('dispose', () => freed.push(name));
  disposeWorldMaterials(materials);
  assert.deepEqual(freed.sort(), ['Flat', 'Ground', 'Pavement', 'Terrain', 'Verge', 'road']);
});

test('the ground texture is a small opaque-enough tile without seams', async () => {
  const file = 'public/maps/genting/scenery/ground.webp';
  assert.ok(fs.statSync(file).size < 1_700_000);
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [1024, 1024, 4]);
  const n = info.width, at = (x, y, c) => data[(y * n + x) * 4 + c];
  for (let c = 0; c < 4; c++) {
    let seam = 0, inside = 0;
    for (let i = 0; i < n; i++) {
      seam += Math.abs(at(n - 1, i, c) - at(0, i, c)) + Math.abs(at(i, n - 1, c) - at(i, 0, c));
      inside += Math.abs(at(500, i, c) - at(501, i, c)) + Math.abs(at(i, 500, c) - at(i, 501, c));
    }
    assert.ok(seam < inside * 1.6, `channel ${c}: ${seam} against ${inside}`);
  }
  for (let i = 3; i < data.length; i += 4) assert.ok(data[i] > 0);
  const texture = configureGroundTexture(new Texture());
  assert.deepEqual([texture.wrapS, texture.wrapT, texture.colorSpace], [RepeatWrapping, RepeatWrapping, NoColorSpace]);
});

test('bend tightness is read without blending it across the 100 m folds', () => {
  const pavement = createWorldMaterials(library(), new Texture()).Pavement, shader = { uniforms: {}, ...ShaderLib.standard };
  pavement.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /texelFetch\(roadMap/);
  assert.doesNotMatch(shader.fragmentShader, /road\.z/);
});

/** Wheel tracks and repairs that the map lets through at a position, 0 to 1. */
const wearAt = (x, z) => Math.min(1, readRoad(x, z).raw % 1 / 0.9);

test('wheel tracks and repairs are gone where the climb and the loop share the ground', () => {
  let jumps = 0, untouched = 0, checked = 0;
  for (let d = CLIMB_LENGTH - 120; d < CLIMB_LENGTH; d += 0.5) for (let offset = -5.5; offset <= 5.5; offset += 0.5) {
    const { point, right } = climbFrame(d), x = point.x + right.x * offset, z = point.z + right.z * offset, read = readRoad(x, z);
    // Lanes that change by more than the step itself are a jump between the two roads.
    const next = readRoad(x + 0.5, z), below = readRoad(x, z + 0.5);
    if (Math.max(Math.abs(next[0] - read[0]), Math.abs(below[0] - read[0])) > 0.8) {
      jumps++;
      assert.equal(wearAt(x, z), 0, `${d.toFixed(1)} m, ${offset}: lane ${read[0]} beside ${next[0]} and ${below[0]}`);
    }
    if (d < CLIMB_LENGTH - 90) { checked++; if (wearAt(x, z) > 0.35) untouched++; }
  }
  assert.ok(jumps > 50, `${jumps} jumps`);
  assert.equal(untouched, checked, 'the climb keeps its tracks before the join');
});

test('wear fades over at least 10 m towards the join, without steps', () => {
  let last = null, from = null, to = null;
  for (let d = CLIMB_LENGTH - 90; d < CLIMB_LENGTH; d += 1) {
    const { point } = climbFrame(d), wear = wearAt(point.x, point.z);
    // Tight bends themselves change the wear by about 0.1 from piece to piece.
    if (last !== null) assert.ok(Math.abs(wear - last) < 0.2, `${d}: ${last} to ${wear}`);
    if (from === null && wear < 0.38) from = d;
    if (to === null && wear === 0) to = d;
    last = wear;
  }
  assert.ok(to - from >= 10, `${from} to ${to}`);
});

test('each lane has one pair of wheel tracks inside its lines, with grime outside them', () => {
  const tracks = [-1, 1].map(side => TRACKS.lane + side * TRACKS.wheel);
  assert.ok(tracks[0] > 0.6 && tracks[1] < LANE_WIDTH - 0.6, `${tracks}`);
  assert.equal(TRACKS.lane, LANE_WIDTH / 2);
  assert.ok(Math.abs(tracks[1] - tracks[0] - 1.55) < 0.1, 'as far apart as the wheels of a car');
  assert.ok(GRIME[0] > EDGE_LINE && GRIME[1] <= ROAD_WIDTH / 2);
  const { fragmentShader } = compile(createWorldMaterials(library(), new Texture()).Pavement);
  assert.match(fragmentShader, /three \? min\(side, abs\(side - 3\.400\)\) : abs\(side - 1\.750\)/);
  assert.match(fragmentShader, /abs\(aside - 0\.780\)/);
  assert.ok(fragmentShader.includes(`smoothstep(${GRIME.map(v => v.toFixed(3)).join(', ')}, side`));
});

test('road repairs are small, rare and faint', () => {
  assert.ok(REPAIRS.halfLength[1] * 2 <= 3.2 && REPAIRS.halfWidth[1] * 2 <= 1.8, 'no larger than a real patch');
  assert.ok(REPAIRS.middle[0] - REPAIRS.halfWidth[1] > 0.2 && REPAIRS.middle[1] + REPAIRS.halfWidth[1] < LANE_WIDTH, 'within one lane');
  assert.ok(REPAIRS.share <= 0.06 && REPAIRS.strength <= 0.4 && REPAIRS.ragged >= 0.15);
  const { fragmentShader } = compile(createWorldMaterials(library(), new Texture()).Pavement);
  for (const value of [...REPAIRS.halfLength, ...REPAIRS.halfWidth, ...REPAIRS.middle, REPAIRS.share, REPAIRS.strength, REPAIRS.ragged]) assert.ok(fragmentShader.includes(value.toFixed(3)));
});

test('steep ground is painted from the side, blended both between top and side and between the two sides', () => {
  const { Terrain, Ground, Verge } = createWorldMaterials(library(), new Texture());
  for (const material of [Terrain, Ground, Verge]) {
    const { fragmentShader } = compile(material), side = fragmentShader.slice(fragmentShader.indexOf('vec4 groundSide('));
    assert.match(side, /p\.zy/);
    assert.match(side, /p\.xy/);
    assert.match(fragmentShader, /float wall = /);
    assert.doesNotMatch(fragmentShader, /abs\(n\.x\) > abs\(n\.z\)/);
  }
});

test('the joined ground material holds the paint of every part and nothing the others lack', () => {
  const { Ground, Terrain, Pavement } = createWorldMaterials(library(), new Texture()), shader = compile(Ground);
  assert.equal(Ground.vertexColors, true);
  assert.equal(Ground.side, DoubleSide);
  assert.match(shader.vertexShader, /attribute float groundKind;/);
  const body = (source, name) => { const at = source.indexOf(`vec4 ${name}(vec3 p`); assert.ok(at > 0, name); return source.slice(at, source.indexOf('\n}\n', at)); };
  assert.equal(body(shader.fragmentShader, 'terrainColor'), body(compile(Terrain).fragmentShader, 'terrainColor'));
  assert.equal(body(shader.fragmentShader, 'roadColor'), body(compile(Pavement).fragmentShader, 'roadColor'));
});

test('in thick mist kerbs, lines and walls stay clearer than the road between them', () => {
  const materials = createWorldMaterials(library(), new Texture());
  for (const [name, edge] of [['Flat', /uThick > 0\.0 && true/], ['Ground', /uThick > 0\.0 && \(vGroundKind > 2\.5\)/]]) {
    const { uniforms, fragmentShader } = compile(materials[name]);
    assert.equal(uniforms.uThick, thickUniforms.uThick);
    assert.match(fragmentShader, edge);
    assert.ok(!fragmentShader.includes('#include <fog_fragment>'), 'fog falls only once');
  }
  for (const name of ['Terrain', 'Pavement', 'Verge']) assert.match(compile(materials[name]).fragmentShader, /#include <fog_fragment>/);
});
