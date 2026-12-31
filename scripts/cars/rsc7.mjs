// Reads the parts of a GTA V model (.yft) and of its pictures (.ytd) that the car converters need.
import fs from 'node:fs/promises';
import zlib from 'node:zlib';

/** The size of one half of the file, from the pages it lists. */
function sizeOf(flags) {
  const bit = (at, mask = 1) => (flags >>> at) & mask;
  const counts = [bit(27), bit(26), bit(25), bit(24), bit(17, 0x7f), bit(11, 0x3f), bit(7, 0xf), bit(5, 3), bit(4)];
  return (0x200 << (flags & 0xf)) * counts.reduce((sum, count, i) => sum + count * 2 ** i, 0);
}

/** Both halves in one buffer, and "to", which follows a pointer: 0 for none. */
async function open(path) {
  const bytes = await fs.readFile(path);
  if (bytes.toString('latin1', 0, 4) !== 'RSC7') throw new Error(`${path} is not an open GTA V resource`);
  const data = zlib.inflateRawSync(bytes.subarray(16)), first = sizeOf(bytes.readUInt32LE(8));
  const to = at => {
    const high = data.readUInt32LE(at + 4), low = data.readUInt32LE(at), base = high || low ? low >>> 28 : 0;
    return base === 5 ? low & 0xfffffff : base === 6 ? first + (low & 0xfffffff) : 0;
  };
  const text = at => at ? data.toString('latin1', at, data.indexOf(0, at)) : '';
  return { data, first, to, text };
}

/** Bytes that each part of a vertex takes: place, weights, bones, normal, two colours, eight picture places, tangent, binormal. */
const PARTS = [12, 4, 4, 12, 4, 4, 8, 8, 8, 8, 8, 8, 8, 8, 16, 16];

function readDrawable({ data, to, text }, at, shaders, bones) {
  const list = to(at + 0x50), meshes = [];
  if (!list) return meshes;
  for (let m = 0; m < data.readUInt16LE(list + 8); m++) {
    const model = to(to(list) + m * 8), shaderOf = to(model + 0x20);
    for (let g = 0; g < data.readUInt16LE(model + 0x10); g++) {
      const geometry = to(to(model + 8) + g * 8), vertices = to(geometry + 0x18), layout = to(vertices + 0x30), flags = data.readUInt32LE(layout);
      const stride = data.readUInt16LE(vertices + 8), count = data.readUInt32LE(vertices + 0x18), start = to(vertices + 0x10), corners = to(to(geometry + 0x38) + 0x10);
      const offsets = [];
      PARTS.reduce((sum, size, part) => { if (!(flags >>> part & 1)) return sum; offsets[part] = sum; return sum + size; }, 0);
      const floats = (part, size) => {
        const values = new Float32Array(count * size);
        for (let v = 0; v < count; v++) for (let d = 0; d < size; d++) values[v * size + d] = data.readFloatLE(start + v * stride + offsets[part] + d * 4);
        return values;
      };
      const listed = to(geometry + 0x68);
      // Every corner of a car hangs on one bone.
      const boneOf = v => {
        if (offsets[2] === undefined) return '';
        const own = start + v * stride + offsets[2], weights = start + v * stride + offsets[1];
        const heaviest = [0, 1, 2, 3].reduce((best, i) => data[weights + i] > data[weights + best] ? i : best, 0);
        return bones[data.readUInt16LE(listed + data[own + heaviest] * 2)]?.name ?? '';
      };
      meshes.push({
        ...shaders[data.readUInt16LE(shaderOf + g * 2)],
        positions: floats(0, 3), normals: floats(3, 3), uvs: floats(6, 2), uvs2: offsets[7] === undefined ? null : floats(7, 2),
        bones: Array.from({ length: count }, (_, v) => boneOf(v)),
        indices: Uint32Array.from({ length: data.readUInt32LE(geometry + 0x58) }, (_, i) => data.readUInt16LE(corners + i * 2)),
      });
    }
  }
  return meshes;
}

const DIFFUSE = 0xf1fe2b71, SECOND = 0x0ad3a268;
/** readYft(path) -> { body, wheel, bones }: x to the right, y forwards, z up. A mesh has a number and the names of its pictures; "wheel" lies around its own hub. */
export async function readYft(path) {
  const file = await open(path), { data, to, text } = file, drawable = to(0x30), group = to(drawable + 0x10), skeleton = to(drawable + 0x18);
  const shaders = Array.from({ length: data.readUInt16LE(group + 0x18) }, (_, i) => {
    const shader = to(to(group + 0x10) + i * 8), settings = to(shader), count = data[shader + 0x10], pictures = {};
    let names = settings + count * 16;
    for (let p = 0; p < count; p++) names += data[settings + p * 16] * 16;
    for (let p = 0; p < count; p++) if (!data[settings + p * 16] && to(settings + p * 16 + 8)) pictures[data.readUInt32LE(names + p * 4)] = text(to(to(settings + p * 16 + 8) + 0x28));
    return { shader: i, picture: pictures[DIFFUSE], second: pictures[SECOND] };
  });
  const bones = Array.from({ length: data.readUInt16LE(skeleton + 0x5e) }, (_, i) => {
    const bone = to(skeleton + 0x20) + i * 0x50;
    return { name: text(to(bone + 0x38)), parent: data.readInt16LE(bone + 0x32), place: [0x10, 0x14, 0x18].map(d => data.readFloatLE(bone + d)) };
  });
  // The wheel is a part of its own, listed with what the car's physics can break off.
  const physics = to(to(0xf0) + 0x10), parts = to(physics + 0xd0);
  const wheel = Array.from({ length: data[physics + 0x11e] }, (_, i) => to(to(parts + i * 8) + 0xa0)).filter(Boolean).flatMap(at => readDrawable(file, at, shaders, bones));
  return { body: readDrawable(file, drawable, shaders, bones), wheel, bones };
}

/** DXT5 -> RGBA. */
function unpackDxt5(source, width, height) {
  const out = Buffer.alloc(width * height * 4);
  for (let by = 0, at = 0; by < Math.ceil(height / 4); by++) for (let bx = 0; bx < Math.ceil(width / 4); bx++, at += 16) {
    const a = [source[at], source[at + 1]], high = a[0] > a[1];
    for (let i = 1; i < (high ? 7 : 5); i++) a.push(((high ? 7 : 5) - i) / (high ? 7 : 5) * a[0] + i / (high ? 7 : 5) * a[1]);
    if (!high) a.push(0, 255);
    const alphas = source.readUIntLE(at + 2, 6), ends = [source.readUInt16LE(at + 8), source.readUInt16LE(at + 10)], picks = source.readUInt32LE(at + 12);
    const c = ends.map(v => [(v >> 11) * 255 / 31, (v >> 5 & 63) * 255 / 63, (v & 31) * 255 / 31]);
    c.push(c[0].map((v, d) => (2 * v + c[1][d]) / 3), c[0].map((v, d) => (v + 2 * c[1][d]) / 3));
    for (let i = 0; i < 16; i++) {
      const x = bx * 4 + i % 4, y = by * 4 + (i >> 2);
      if (x >= width || y >= height) continue;
      out.set([...c[picks >>> i * 2 & 3], a[Math.floor(alphas / 8 ** i) % 8]].map(Math.round), (y * width + x) * 4);
    }
  }
  return out;
}

/** readYtd(path) -> Map<name, { width, height, data }>: RGBA pictures. */
export async function readYtd(path) {
  const { data, to, text } = await open(path), pictures = new Map();
  for (let i = 0; i < data.readUInt16LE(0x38); i++) {
    const at = to(to(0x30) + i * 8), width = data.readUInt16LE(at + 0x50), height = data.readUInt16LE(at + 0x52), start = to(at + 0x70);
    if (data.toString('latin1', at + 0x58, at + 0x5c) === 'DXT5') pictures.set(text(to(at + 0x28)), { width, height, data: unpackDxt5(data.subarray(start), width, height) });
  }
  return pictures;
}
