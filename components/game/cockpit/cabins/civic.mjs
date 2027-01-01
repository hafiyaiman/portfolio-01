// What buildCabin.mjs has to know about the interior of the original Civic Type R, a GTA V model of a car with its wheel on the left.
import { readYft } from '../../../../scripts/cars/rsc7.mjs';

/** The interior has one picture, made of plain patches. The patch a triangle lies on, in eighths across and down, tells its material. */
const patch = ({ uvs }, corners) => [0, 1].map(axis => Math.floor(((corners.reduce((sum, v) => sum + uvs[v * 2 + axis], 0) / 3 % 1 + 1) % 1) * 8)).join('');

/** The same cloth is on the roof, the doors and the floor. */
const CLOTH = '25', cloth = height => height > 1.02 ? 'lining' : height < 0.5 ? 'carpet' : 'fabric';

/** The car as on the road, as in scripts/build-civic.mjs, but mirrored: the wheel comes to the right. One mesh for each material and bone. */
async function read(path, spec) {
  const { body, bones } = await readYft(path), hub = name => bones.find(bone => bone.name === name).place, [fore, aft] = [hub('wheel_lf'), hub('wheel_lr')];
  const front = spec.wheelbase * (1 - spec.frontWeight), along = spec.wheelbase / (fore[1] - aft[1]), height = (fore[2] + aft[2]) / 2;
  return body.flatMap((mesh, k) => {
    const sets = new Map(), positions = new Float32Array(mesh.positions.length), normals = new Float32Array(positions.length);
    for (let v = 0; v < positions.length; v += 3) {
      const [x, y, z] = mesh.positions.subarray(v, v + 3), [nx, ny, nz] = mesh.normals.subarray(v, v + 3);
      positions.set([x, z - height + spec.radius, (y - fore[1]) * along + front], v);
      normals.set([nx, nz, ny], v);
    }
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const corners = [...mesh.indices.subarray(i, i + 3)], bone = mesh.bones[corners[0]], spot = mesh.shader === 8 && patch(mesh, corners), material = !spot ? `shader ${mesh.shader}` : spot === CLOTH ? cloth(corners.reduce((sum, v) => sum + positions[v * 3 + 1], 0) / 3) : `patch ${spot}`, key = `${bone}/${material}`;
      if (!sets.has(key)) sets.set(key, { bone, material, indices: [] });
      sets.get(key).indices.push(corners[0], corners[2], corners[1]);
    }
    return [...sets.values()].map(({ bone, material, indices }) => ({ path: `/${bone}/${k}`, name: bone, material, positions, normals, uvs: mesh.uvs, indices: Uint32Array.from(indices) }));
  });
}

const LOOKS = {
  'shader 3': 'gloss', 'shader 6': 'print', 'shader 9': 'fabric', 'shader 11': 'black', 'shader 13': 'black', 'shader 15': 'mirror', 'shader 16': 'mirror', 'shader 12': 'gloss', 'shader 21': 'lamps',
  lining: 'lining', carpet: 'carpet', fabric: 'fabric', 'patch 56': 'fabric',
  'patch 35': 'dash', 'patch 45': 'crimson', 'patch 66': 'red', 'patch 67': 'red',
};
const civic = {
  read,
  look({ name, material }) {
    if (material === 'shader 18') return /^wind/.test(name) ? 'glass' : null;
    if (name === 'steeringwheel') return material === 'shader 2' ? 'metal' : material === 'patch 35' ? 'leather' : /^(lining|carpet|fabric)$/.test(material) ? 'metal' : 'gloss';
    if (!/^(misc_[cdj]|door_[dp]side_f|chassis)$/.test(name) || material === 'shader 11' && name === 'chassis') return null;
    return LOOKS[material] ?? (material.startsWith('patch') ? 'print' : null);
  },
  steering: ({ name }) => name === 'steeringwheel',
  rim: ({ material }) => material === 'patch 35',
  dials: { part: ({ material }) => material === 'shader 21', Revs: [0.05, 0, 0.045], Speed: [-0.05, 0, 0.045] },
  screen: ({ material }) => material === 'shader 12',
  lamps: { width: 0.03 },
  /** From the middle of the wheel to the driver's eye. */
  eye: [0, 0.27, -0.4],
};
export default civic;
