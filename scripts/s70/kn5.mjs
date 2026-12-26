// Reads the meshes of an Assetto Corsa car file (KN5, not encrypted). Textures are skipped.
import fs from 'node:fs/promises';
import { Matrix3, Matrix4, Vector3 } from 'three';

/** readKn5(path) -> Promise<{ name, path, material, positions, normals, indices }[]>: meshes in metres, y up, nose towards +z. */
export async function readKn5(path) {
  const file = await fs.readFile(path);
  if (file.toString('latin1', 0, 6) !== 'sc6969') throw new Error(`${path} is not a KN5 file`);
  let at = 6;
  const int = () => (at += 4, file.readInt32LE(at - 4));
  const skip = bytes => { at += bytes; };
  const text = () => { const length = int(); if (length < 0 || length > 4096) throw new Error(`Bad name at byte ${at}`); at += length; return file.toString('utf8', at - length, at); };
  const version = int();
  if (version > 5) skip(4);
  for (let count = int(); count > 0; count--) { skip(4); text(); skip(int()); }
  const materials = Array.from({ length: int() }, () => {
    const name = text();
    text(); skip(version > 4 ? 6 : 2);
    for (let count = int(); count > 0; count--) { text(); skip(40); }
    for (let count = int(); count > 0; count--) { text(); skip(4); text(); }
    return name;
  });
  const meshes = [], vector = new Vector3();
  const node = (parent, parentPath) => {
    const kind = int(), name = text(), children = int(), path = `${parentPath}/${name}`;
    let matrix = parent;
    skip(1);
    if (kind === 1) {
      matrix = new Matrix4().fromArray(Array.from({ length: 16 }, (_, i) => file.readFloatLE(at + i * 4))).premultiply(parent);
      skip(64);
    } else {
      skip(3);
      if (kind === 3) for (let count = int(); count > 0; count--) { text(); skip(64); }
      const stride = kind === 2 ? 44 : 76, count = int(), start = at, turn = new Matrix3().getNormalMatrix(matrix);
      const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3);
      const read = offset => vector.set(file.readFloatLE(offset), file.readFloatLE(offset + 4), file.readFloatLE(offset + 8));
      for (let v = 0; v < count; v++) {
        read(start + v * stride).applyMatrix4(matrix).toArray(positions, v * 3);
        read(start + v * stride + 12).applyNormalMatrix(turn).toArray(normals, v * 3);
      }
      skip(count * stride);
      const indices = Uint32Array.from({ length: int() }, () => (at += 2, file.readUInt16LE(at - 2)));
      const material = materials[int()];
      skip(kind === 2 ? 29 : 12);
      meshes.push({ name, path, material, positions, normals, indices });
    }
    for (let i = 0; i < children; i++) node(matrix, path);
  };
  node(new Matrix4(), '');
  return meshes;
}
