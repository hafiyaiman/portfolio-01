// Light versions of the road cars for the bays of the car park: one mesh each, wheels included, colours in the vertices. What takes the paint is white, so that every parked car can tint it.
// Reads public/models/<car>-low.glb, writes public/models/parked.glb. Run: node --experimental-strip-types scripts/build-parked-cars.mjs
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import { CARS } from '../components/game/garage/cars.ts';
import { PARKED_MODELS } from '../components/game/environment/parkingFloors.ts';
import { mountsOf, staticLengthOf } from '../components/game/physics/vehicle.ts';
import { createGlb, readAccessor, readGlb, writeGlb } from './lib/glb.mjs';

/** Largest error in metres: of the paint, which is what is seen, and of everything else. */
const ERROR = { paint: 0.022, rest: 0.04 };
await MeshoptSimplifier.ready;
const glb = createGlb(), material = glb.addMaterial({ name: 'Parked car', pbrMetallicRoughness: { metallicFactor: 0.3, roughnessFactor: 0.4 } });
function reduce(positions, normals, indices, error) {
  let reduced;
  do {
    [reduced] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(indices), positions, 3, normals, 3, [0.02, 0.02, 0.02], null, 3, error, ['ErrorAbsolute', 'Prune', 'Permissive']);
    error /= 2;
  } while (!reduced.length && error > 1e-5);
  return reduced;
}
/** The normals of the full model no longer fit the few faces left and show as blotches. New ones, with an edge where faces meet at more than 35 degrees. */
function shade({ positions, colors, indices }) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(Float32Array.from(colors), 3));
  geometry.setIndex(indices);
  const { attributes: { position, normal, color }, index } = mergeVertices(toCreasedNormals(geometry, 35 * Math.PI / 180));
  return { positions: position.array, normals: normal.array, colors: color.array, indices: Uint32Array.from(index.array) };
}
for (const id of PARKED_MODELS) {
  const { gltf, views } = await readGlb(`public/models/${id}-low.glb`), { spec, paint } = CARS[id], made = { positions: [], colors: [], indices: [] };
  for (const node of gltf.nodes) if (node.mesh !== undefined) for (const { attributes, indices, material: own } of gltf.meshes[node.mesh].primitives) {
    const { name, pbrMetallicRoughness: { baseColorFactor = [1, 1, 1] } = {} } = gltf.materials[own], isPaint = name === paint;
    const positions = readAccessor(gltf, views, attributes.POSITION), normals = readAccessor(gltf, views, attributes.NORMAL), faces = reduce(positions, normals, readAccessor(gltf, views, indices), isPaint ? ERROR.paint : ERROR.rest);
    const used = [...new Set(faces)], at = new Map(used.map((v, i) => [v, i])), color = isPaint ? [1, 1, 1] : baseColorFactor.slice(0, 3).map(v => Math.min(0.85, v));
    const places = node.name.startsWith('Wheel') ? mountsOf(spec).map(([x, y, z], i) => new Matrix4().makeRotationY(i % 2 ? 0 : Math.PI).setPosition(x, spec.cgHeight + y - staticLengthOf(spec), z)) : [new Matrix4()];
    for (const place of places) {
      const first = made.positions.length / 3, p = new Vector3();
      for (const v of used) {
        made.positions.push(...p.fromArray(positions, v * 3).applyMatrix4(place));
        made.colors.push(...color);
      }
      for (const v of faces) made.indices.push(first + at.get(v));
    }
  }
  const mesh = shade(made);
  glb.addNode({ name: id, mesh: glb.addMesh({ ...mesh, name: id, material }) });
  const ys = made.positions.filter((_, i) => i % 3 === 1);
  console.log(`${id}: ${made.indices.length / 3} triangles, from ${Math.min(...ys).toFixed(2)} to ${ys.reduce((a, b) => Math.max(a, b)).toFixed(2)} m`);
}
const { gltf, views } = glb.build();
console.log(`parked.glb: ${(await writeGlb('public/models/parked.glb', gltf, views) / 1024).toFixed(0)} KiB`);
