// Changes numbers inside a GLB in place, leaving the rest of the file as it is.
import fs from 'node:fs/promises';

const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, KIND = { 5120: ['Int8', 1], 5121: ['Uint8', 1], 5122: ['Int16', 2], 5123: ['Uint16', 2], 5125: ['Uint32', 4], 5126: ['Float32', 4] };

/** A GLB with its binary part left as it is, so that only what turns changes. */
export async function readPlain(name) {
  const bytes = await fs.readFile(name), length = bytes.readUInt32LE(12);
  return { gltf: JSON.parse(bytes.subarray(20, 20 + length)), tail: bytes.subarray(20 + length) };
}

export async function writePlain(name, { gltf, tail }) {
  const text = Buffer.from(JSON.stringify(gltf)), json = Buffer.alloc(Math.ceil(text.length / 4) * 4, 32), header = Buffer.alloc(20);
  text.copy(json);
  [0x46546c67, 2, 20 + json.length + tail.length, json.length, 0x4e4f534a].forEach((value, i) => header.writeUInt32LE(value, i * 4));
  await fs.writeFile(name, Buffer.concat([header, json, tail]));
}

export function open({ gltf, tail }, id) {
  const accessor = gltf.accessors[id], [kind, bytes] = KIND[accessor.componentType], width = WIDTH[accessor.type];
  const view = gltf.bufferViews[accessor.bufferView], stride = view.byteStride ?? width * bytes;
  if (view.extensions) throw new Error('Compressed geometry');
  const data = new DataView(tail.buffer, tail.byteOffset + 8 + (view.byteOffset ?? 0), view.byteLength), at = (i, k) => (accessor.byteOffset ?? 0) + i * stride + k * bytes;
  return { accessor, width, get: (i, k) => data[`get${kind}`](at(i, k), true), set: (i, k, value) => data[`set${kind}`](at(i, k), value, true) };
}
