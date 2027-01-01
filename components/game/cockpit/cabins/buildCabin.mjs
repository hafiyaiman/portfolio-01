// Makes the interior of a car whose original is a KN5 file. What differs from car to car is in <car>.mjs beside it.
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Matrix4, Mesh, MeshStandardMaterial, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { join, simplified } from '../../../../scripts/cars/textured.mjs';
import { anchor, discOf, geometryOf, LOOKS, shade } from '../cockpitParts.mjs';

const boxOf = positions => {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  positions.forEach((v, i) => { low[i % 3] = Math.min(low[i % 3], v); high[i % 3] = Math.max(high[i % 3], v); });
  return { low, high, middle: low.map((v, i) => (v + high[i]) / 2) };
};

/** The places of the original on the game's car: the same as in scripts/build-cars.mjs. */
function placing(meshes, outside, spec, lift = 0) {
  const all = meshes.flatMap(mesh => outside.split?.(mesh) ?? [mesh]);
  const tire = corner => boxOf(all.find(mesh => mesh.path.includes(`/WHEEL_${corner}/`) && mesh.material === outside.tire).positions);
  const fore = tire('LF'), aft = tire('LR'), shell = boxOf(all.filter(outside.shell).flatMap(mesh => [...mesh.positions]));
  const across = outside.width / (shell.high[0] - shell.low[0]), along = spec.wheelbase / (fore.middle[2] - aft.middle[2]), tall = outside.tall ?? across;
  return new Matrix4().makeTranslation(-shell.middle[0] * across, spec.radius + (lift - fore.middle[1]) * tall, spec.wheelbase * (1 - spec.frontWeight) - fore.middle[2] * along).multiply(new Matrix4().makeScale(across, tall, along));
}

const pointsOf = ({ positions }) => Array.from({ length: positions.length / 3 }, (_, v) => new Vector3().fromArray(positions, v * 3));
function placed(mesh, place) {
  const turn = place.clone().invert().transpose(), positions = new Float32Array(mesh.positions.length), normals = new Float32Array(positions.length), at = new Vector3();
  for (let v = 0; v < positions.length; v += 3) {
    at.fromArray(mesh.positions, v).applyMatrix4(place).toArray(positions, v);
    at.fromArray(mesh.normals, v).transformDirection(turn).toArray(normals, v);
  }
  return { ...mesh, positions, normals, uvs: new Float32Array(positions.length / 3 * 2) };
}

const treeOf = meshes => {
  const loose = new Float32Array(meshes.reduce((sum, { indices }) => sum + indices.length * 3, 0));
  let at = 0;
  for (const { positions, indices } of meshes) for (const v of indices) { loose.set(positions.subarray(v * 3, v * 3 + 3), at); at += 3; }
  return new MeshBVH(new BufferGeometry().setAttribute('position', new BufferAttribute(loose, 3)));
};

/** The triangles that can be seen from the seat. A mirror looks past the cabin, so its back is not needed. */
function seenFrom(eyes, mesh, tree) {
  const ray = new Ray(), corners = [new Vector3(), new Vector3(), new Vector3()], middle = new Vector3(), spot = new Vector3(), kept = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    corners.forEach((corner, k) => corner.fromArray(mesh.positions, mesh.indices[i + k] * 3));
    middle.copy(corners[0]).add(corners[1]).add(corners[2]).divideScalar(3);
    const seen = eyes.some(eye => [middle, ...corners].some(point => {
      const away = spot.copy(point).lerp(middle, 0.1).sub(ray.origin.copy(eye)).length();
      ray.direction.copy(spot).divideScalar(away);
      const hit = tree.raycastFirst(ray, DoubleSide);
      return !hit || hit.distance > away - 0.004;
    }));
    if (seen) kept.push(...mesh.indices.subarray(i, i + 3));
  }
  return { ...mesh, indices: Uint32Array.from(kept) };
}

/** Triangles with a picture laid on from the side that each faces most, in metres. Glass is turned to face outwards, for the rain on it. */
function laidOut({ positions, normals, indices }, look) {
  const to = { position: [], normal: [], uv: [] }, [a, b, c] = [new Vector3(), new Vector3(), new Vector3()], facing = new Vector3(), cabin = new Vector3(0, 1, -0.3);
  for (let i = 0; i < indices.length; i += 3) {
    let order = [...indices.subarray(i, i + 3)];
    [a, b, c].forEach((corner, k) => corner.fromArray(positions, order[k] * 3));
    facing.copy(b).sub(a).cross(c.clone().sub(a));
    if (facing.lengthSq() < 1e-18) continue;
    const inwards = look === 'glass' && facing.dot(a.clone().sub(cabin)) < 0, [x, y, z] = facing.toArray().map(Math.abs);
    if (inwards) order = [order[0], order[2], order[1]];
    for (const v of order) {
      const [px, py, pz] = positions.subarray(v * 3, v * 3 + 3), n = normals.subarray(v * 3, v * 3 + 3);
      to.position.push(px, py, pz);
      if (look === 'glass') to.normal.push(...facing.clone().normalize().multiplyScalar(inwards ? -1 : 1).toArray().map((own, d) => Math.sign(n[0] * facing.x + n[1] * facing.y + n[2] * facing.z) * (inwards ? -1 : 1) * n[d] || own));
      else to.normal.push(...n);
      to.uv.push(...(x >= y && x >= z ? [pz, py] : y >= z ? [px, pz] : [px, py]));
    }
  }
  return to;
}

/** How far a surface may move, in metres, and how much a bent normal counts. */
const ERROR = { usual: [0.0006, 0.004], fabric: [0.002, 0.004], lining: [0.0012, 0.004], print: [0.0003, 0.001], mirror: [0.0001, 0.01], glass: [0.0008, 0.02], leather: [0.0005, 0.006] };

/** A dial or screen, moved to the driver until no part of what it lies on stands out before it. A screen also leans as that does. */
function cleared(disc, wide, tall, tree, leans = false) {
  const right = new Vector3().crossVectors(disc.up, disc.toDriver), ray = new Ray(), found = [], REACH = 0.03;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    if (!leans && i * i + j * j > 16) continue;
    const a = i / 8 * wide, b = j / 8 * tall;
    ray.origin.copy(disc.middle).addScaledVector(right, a).addScaledVector(disc.up, b).addScaledVector(disc.toDriver, REACH);
    ray.direction.copy(disc.toDriver).negate();
    const hit = tree.raycastFirst(ray, DoubleSide);
    if (hit && hit.distance < 2 * REACH) found.push([b, REACH - hit.distance]);
  }
  let { up, toDriver } = disc, lean = 0;
  if (leans && found.length > 40) {
    const [b, out] = [0, 1].map(k => found.reduce((sum, each) => sum + each[k], 0) / found.length), slope = found.reduce((sum, each) => sum + (each[0] - b) * (each[1] - out), 0) / found.reduce((sum, each) => sum + (each[0] - b) ** 2, 0);
    if (Math.abs(slope) < 0.5) {
      lean = slope;
      [up, toDriver] = [up.clone().addScaledVector(toDriver, slope).normalize(), toDriver.clone().addScaledVector(up, -slope).normalize()];
    }
  }
  const out = Math.max(0, ...found.map(([b, out]) => out - lean * b));
  return { ...disc, up, toDriver, middle: disc.middle.clone().addScaledVector(disc.toDriver, out) };
}

export function buildCabin(meshes, facts, outside, spec) {
  const place = outside ? placing(meshes, outside, spec, facts.lift) : new Matrix4(), { coarser = 1 } = facts, root = new Group(), turning = new Group();
  root.name = 'Cockpit';
  turning.name = 'SteeringWheel';
  const parts = meshes.map(mesh => ({ ...mesh, look: facts.look(mesh) })).filter(({ look }) => look).map(mesh => {
    // A part with very many triangles is made simpler at once, by less than one can see: what follows takes its time over each.
    const whole = placed(mesh, place);
    return whole.indices.length < 3000 ? whole : { ...whole, ...simplified(join([whole], true), (ERROR[mesh.look] ?? ERROR.usual)[0] * coarser / 3, 0.004), path: mesh.path, name: mesh.name, material: mesh.material, look: mesh.look };
  });

  // The wheel lies flat round its own middle, with +y to the driver.
  const rim = discOf(parts.filter(mesh => facts.steering(mesh) && facts.rim(mesh)).flatMap(pointsOf)), wheelPlace = new Matrix4();
  wheelPlace.makeBasis(new Vector3(1, 0, 0), rim.toDriver, new Vector3(1, 0, 0).cross(rim.toDriver)).setPosition(rim.middle).decompose(turning.position, turning.quaternion, turning.scale);
  root.add(turning);
  const eye = rim.middle.clone().add(new Vector3(...facts.eye)), eyes = [[0, 0, 0], [0.06, 0.03, 0], [-0.06, 0.03, 0], [0, -0.05, 0.05]].map(off => eye.clone().add(new Vector3(...off)));

  const wheel = parts.filter(facts.steering), room = parts.filter(mesh => !facts.steering(mesh)), solid = room.filter(({ look }) => look !== 'glass');
  const inTheWay = treeOf(solid);
  for (const [list, parent, stands] of [[room, root, null], [wheel, turning, wheelPlace]]) for (const look of new Set(list.map(mesh => mesh.look))) {
    let same = list.filter(mesh => mesh.look === look);
    if (stands) same = same.map(mesh => placed(mesh, stands.clone().invert()));
    else if (look !== 'mirror' && look !== 'glass') same = same.map(mesh => seenFrom(eyes, mesh, inTheWay));
    const whole = join(same, false);
    if (!whole.indices.length) continue;
    const [error, bend] = ERROR[look] ?? ERROR.usual, geometry = geometryOf(laidOut(simplified(whole, error * coarser, bend), look));
    if (look !== 'glass') shade(geometry, inTheWay, stands);
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ name: LOOKS[look], side: DoubleSide, vertexColors: look !== 'glass' }));
    mesh.name = LOOKS[look];
    parent.add(mesh);
    console.log(`${stands ? 'wheel ' : ''}${look}: ${whole.indices.length / 3} to ${geometry.index.count / 3} triangles`);
  }

  // A dial is a part of the original, or a place on it: how far to the left and up from its middle, and a radius. One that lies elsewhere names its own part.
  const { part, ...dials } = facts.dials, whole = meshes.filter(part).flatMap(pointsOf), face = discOf(whole.map(point => point.clone().applyMatrix4(place))), size = place.getMaxScaleOnAxis();
  for (const [name, mine] of Object.entries(dials)) {
    const own = mine.part ? meshes.filter(mine.part).flatMap(pointsOf) : whole, side = mine.part ? mine.side : mine;
    const disc = typeof side === 'function' ? discOf(own.filter(({ x }) => side(x)).map(point => point.clone().applyMatrix4(place))) : { ...face, middle: face.middle.clone().add(new Vector3(mine[0] * size, 0, 0)).addScaledVector(face.up, mine[1] * size) };
    const radius = typeof side === 'function' ? Math.min(disc.width, disc.height) / 2 : mine[2] * size;
    root.add(anchor(`Dial${name}`, cleared(disc, radius * 1.8, radius * 1.8, inTheWay), { radius }));
  }
  const corners = meshes.filter(facts.screen).flatMap(pointsOf).map(point => point.applyMatrix4(place)), screen = discOf(corners), along = corners.map(point => point.dot(screen.up)), tall = Math.max(...along) - Math.min(...along);
  // The game's picture is 512 by 300. On a wider screen black is left at its sides.
  const width = Math.min(screen.width, tall * 512 / 300);
  root.add(anchor('Screen', cleared(screen, width, tall, inTheWay, true), { width, height: tall }));
  if (facts.lamps) {
    const { up, toDriver } = face, middle = facts.lamps.at ? new Vector3(...facts.lamps.at).applyMatrix4(place) : face.middle;
    root.add(anchor('Lamps', cleared({ middle, up, toDriver }, facts.lamps.width, facts.lamps.width / 2, inTheWay), { width: facts.lamps.width }));
  }
  return { cockpit: root, eye };
}
