// Reduced Silvia models for driving on Medium and Low; every garage part is kept.
// Source models remain untouched. Run: node scripts/build-car-lods.mjs
import { MeshoptSimplifier } from 'meshoptimizer';
import { createGlb, readAccessor, readGlb, writeGlb } from './lib/glb.mjs';

const root = 'public/models/';
await MeshoptSimplifier.ready;
const base = await readGlb(`${root}silvia-s15.glb`);
const sources = [base, await readGlb(`${root}silvia-customization.glb`)];

// Largest allowed surface error in metres. The rim's fine edges and the seats
// hold most of the triangles, while body panels are what the player looks at.
const ERRORS = {
  medium: { panels: 0.0004, lamps: 0.001, cabin: 0.0015, structure: 0.004, bay: 0.004, rim: 0.0006, tire: 0.001 },
  low: { panels: 0.0025, lamps: 0.003, cabin: 0.006, structure: 0.01, bay: 0.01, rim: 0.003, tire: 0.003 },
};
// Lets hard edges collapse, which bodywork should not, but small dark parts can on Low.
const PERMISSIVE = { medium: [], low: ['lamps', 'cabin', 'structure', 'bay', 'rim', 'tire'] };
// How many metres of surface error a unit change of normal counts as. Reflections
// on paint show a bent normal long before the outline changes.
const normalWeight = kind => kind === 'panels' ? 0.05 : 0.01;

const CABIN = [88, 90, 97, 250], ENGINE_BAY = [206, 229, 230, 287];
function kindOf({ sourcePart, role }) {
  if (sourcePart === 44) return 'rim';
  if (sourcePart === 289) return 'tire';
  if (ENGINE_BAY.includes(sourcePart)) return 'bay';
  if (CABIN.includes(sourcePart)) return 'cabin';
  if (['Chassis', 'Engine', 'Suspension'].includes(role)) return 'structure';
  return role === undefined || role === 'Panels' ? 'panels' : 'lamps';
}

function simplify(positions, normals, indices, error, creaseCost, permissive) {
  const weight = creaseCost / MeshoptSimplifier.getScale(positions, 3);
  let reduced;
  // A whole thin part, such as the belts, can fall within the error and vanish.
  do {
    [reduced] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(indices), positions, 3, normals, 3,
      [weight, weight, weight], null, 3, error, ['ErrorAbsolute', 'Prune', ...(permissive ? ['Permissive'] : [])]);
    error /= 2;
  } while (!reduced.length);
  const [remap, count] = MeshoptSimplifier.compactMesh(reduced);
  const pick = values => {
    const result = new Float32Array(count * 3);
    for (let v = 0; v < remap.length; v++) if (remap[v] < count) result.set(values.subarray(v * 3, v * 3 + 3), remap[v] * 3);
    return result;
  };
  return { positions: pick(positions), normals: pick(normals), indices: reduced };
}

for (const [level, errors] of Object.entries(ERRORS)) {
  const glb = createGlb(), materials = new Map();
  const credit = base.gltf.nodes.find(node => node.name === 'SilviaS15').extras;
  const car = glb.addNode({ name: 'SilviaS15', extras: { ...credit, modifications: `${credit.modifications} Simplified for driving, with the alternate panels included.` } });
  const parents = { Body: glb.addNode({ name: 'Body', parent: car }), Wheel: glb.addNode({ name: 'Wheel', parent: car }) };
  const totals = {};
  for (const { gltf, views } of sources) for (const node of gltf.nodes) {
    if (node.matrix || node.translation || node.rotation || node.scale) throw new Error(`${node.name}: expected assembled coordinates`);
    if (node.mesh === undefined) continue;
    const { primitives } = gltf.meshes[node.mesh];
    if (primitives.length !== 1) throw new Error(`${node.name}: expected one primitive`);
    const [{ attributes, indices, material }] = primitives;
    const definition = JSON.stringify(gltf.materials[material]);
    if (!materials.has(definition)) materials.set(definition, glb.addMaterial(gltf.materials[material]));
    const kind = kindOf(node.extras);
    const mesh = simplify(readAccessor(gltf, views, attributes.POSITION), readAccessor(gltf, views, attributes.NORMAL),
      readAccessor(gltf, views, indices), errors[kind], normalWeight(kind), PERMISSIVE[level].includes(kind));
    glb.addNode({
      name: node.name, extras: node.extras, parent: kind === 'rim' || kind === 'tire' ? parents.Wheel : parents.Body,
      mesh: glb.addMesh({ ...mesh, name: node.name, material: materials.get(definition) }),
    });
    totals[kind] = (totals[kind] ?? 0) + mesh.indices.length / 3;
  }
  const { gltf, views } = glb.build();
  const size = await writeGlb(`${root}silvia-drive-${level}.glb`, gltf, views);
  console.log(`silvia-drive-${level}.glb: ${(size / 1024).toFixed(0)} KiB, triangles for all parts ${JSON.stringify(totals)}`);
}
