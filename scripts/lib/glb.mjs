// Read, build, simplify and write GLB files offline. "views" is one Buffer per gltf.bufferViews entry.
import fs from 'node:fs/promises';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const EXTENSION = 'EXT_meshopt_compression';
const widths = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const arrays = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const strideOf = accessor => widths[accessor.type] * arrays[accessor.componentType].BYTES_PER_ELEMENT;
const bufferOf = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength);

/** parseGlb(bytes: Buffer) -> { gltf, views }: splits a GLB and undoes EXT_meshopt_compression. */
export function parseGlb(bytes) {
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength));
  const bin = bytes.subarray(28 + jsonLength);
  let compressed = false;
  const views = (gltf.bufferViews ?? []).map(view => {
    const packed = view.extensions?.[EXTENSION];
    const { byteOffset = 0, byteLength } = packed ?? view;
    const source = bin.subarray(byteOffset, byteOffset + byteLength);
    if (!packed) return Buffer.from(source);
    compressed = true;
    const data = Buffer.alloc(packed.count * packed.byteStride);
    MeshoptDecoder.decodeGltfBuffer(data, packed.count, packed.byteStride, source, packed.mode, packed.filter);
    delete view.extensions[EXTENSION];
    if (!Object.keys(view.extensions).length) delete view.extensions;
    return data;
  });
  if (compressed) for (const key of ['extensionsUsed', 'extensionsRequired']) {
    const names = (gltf[key] ?? []).filter(name => name !== EXTENSION);
    if (names.length) gltf[key] = names; else delete gltf[key];
  }
  return { gltf, views };
}

/** readGlb(path) -> Promise<{ gltf, views, byteLength }>: parseGlb for a file; byteLength is the file size. */
export async function readGlb(path) {
  const bytes = await fs.readFile(path);
  return { ...parseGlb(bytes), byteLength: bytes.length };
}

/** packGlb(gltf, views) -> Buffer: a GLB with losslessly compressed geometry; the arguments are not changed. */
export function packGlb(gltf, views) {
  gltf = { ...gltf };
  const chunks = [];
  let offset = 0, fallbackOffset = 0;
  const append = data => {
    const start = offset;
    chunks.push(data);
    const pad = (4 - data.length % 4) % 4;
    if (pad) chunks.push(Buffer.alloc(pad));
    offset += data.length + pad;
    return start;
  };
  const users = new Map();
  for (const a of gltf.accessors ?? []) {
    if (!users.has(a.bufferView)) users.set(a.bufferView, []);
    users.get(a.bufferView).push(a);
  }
  if (gltf.bufferViews) gltf.bufferViews = gltf.bufferViews.map((view, id) => {
    const data = views[id];
    const accessors = users.get(id) ?? [];
    const a = accessors[0];
    // Exporter writes tightly packed, separate attributes. Fail safely if that changes.
    if (a && accessors.length === 1 && !a.byteOffset && !a.sparse && (!view.byteStride || view.byteStride === strideOf(a))) {
      const stride = strideOf(a);
      const mode = a.type === 'SCALAR' && [5123, 5125].includes(a.componentType) ? 'INDICES' : 'ATTRIBUTES';
      if (data.length !== a.count * stride || (mode === 'ATTRIBUTES' && stride % 4)) throw new Error('Unexpected geometry layout');
      const encoded = Buffer.from(MeshoptEncoder.encodeGltfBuffer(data, a.count, stride, mode));
      const result = { ...view, buffer: 1, byteOffset: fallbackOffset, byteLength: data.length,
        extensions: { ...view.extensions, [EXTENSION]: { buffer: 0, byteOffset: append(encoded), byteLength: encoded.length, byteStride: stride, count: a.count, mode } } };
      fallbackOffset += Math.ceil(data.length / 4) * 4;
      return result;
    }
    return { ...view, buffer: 0, byteOffset: append(data), byteLength: data.length };
  });
  if (fallbackOffset) {
    gltf.extensionsUsed = [...new Set([...(gltf.extensionsUsed ?? []), EXTENSION])];
    gltf.extensionsRequired = [...new Set([...(gltf.extensionsRequired ?? []), EXTENSION])];
    gltf.buffers = [{ byteLength: offset }, { byteLength: fallbackOffset, extensions: { [EXTENSION]: { fallback: true } } }];
  } else if (offset) gltf.buffers = [{ byteLength: offset }];
  else delete gltf.buffers;
  const json = Buffer.from(JSON.stringify(gltf));
  const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32); json.copy(padded);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67); header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + padded.length + offset, 8);
  header.writeUInt32LE(padded.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
  const binHeader = Buffer.alloc(8); binHeader.writeUInt32LE(offset); binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, padded, binHeader, ...chunks]);
}

/** writeGlb(path, gltf, views) -> Promise<number>: writes packGlb output and returns its size in bytes. */
export async function writeGlb(path, gltf, views) {
  const bytes = packGlb(gltf, views);
  await fs.writeFile(path, bytes);
  return bytes.length;
}

/** readAccessor(gltf, views, id) -> TypedArray: a tightly packed copy of the raw component values. */
export function readAccessor(gltf, views, id) {
  const accessor = gltf.accessors[id], data = views[accessor.bufferView];
  if (!data || accessor.sparse) throw new Error('Sparse or empty accessors are not supported');
  const size = strideOf(accessor), stride = gltf.bufferViews[accessor.bufferView].byteStride ?? size;
  const result = new arrays[accessor.componentType](accessor.count * widths[accessor.type]);
  const target = bufferOf(result), start = accessor.byteOffset ?? 0;
  if (start + (accessor.count - 1) * stride + size > data.length) throw new Error('Accessor exceeds its buffer view');
  if (stride === size) data.copy(target, 0, start, start + target.length);
  else for (let v = 0; v < accessor.count; v++) data.copy(target, v * size, start + v * stride, start + v * stride + size);
  return result;
}

/** simplifyIndices(indices, positions, { ratio = 0.2, error = 0.02, lockBorder = false }) -> Uint32Array: decimated triangles over the same vertices; error is relative to the mesh size. */
export function simplifyIndices(indices, positions, { ratio = 0.2, error = 0.02, lockBorder = false } = {}) {
  return MeshoptSimplifier.simplify(Uint32Array.from(indices), Float32Array.from(positions), 3,
    Math.min(indices.length, Math.max(3, Math.floor(indices.length * ratio / 3) * 3)), error, lockBorder ? ['LockBorder'] : [])[0];
}

/** isLeafCards(indices) -> boolean: true when the mesh is only separate quads of four consecutive vertices. */
export function isLeafCards(indices) {
  return indices.length > 0 && indices.length % 6 === 0 &&
    indices.every((v, k) => v === Math.floor(k / 6) * 4 + [0, 1, 2, 0, 2, 3][k % 6]);
}

/** thinLeafCards(indices, positions, { keepEvery = 4, cardScale = 1.5 }) -> { indices, positions }: keeps one card in keepEvery and enlarges it. */
export function thinLeafCards(indices, positions, { keepEvery = 4, cardScale = 1.5 } = {}) {
  // Decimation cannot simplify disconnected leaf quads without deleting the
  // crown. Keep distributed whole cards and enlarge them to retain coverage.
  const selected = [], result = Float32Array.from(positions);
  for (let card = 0; card < indices.length / 6; card++) {
    if ((card * 13 + Math.floor(card / keepEvery)) % keepEvery !== 0) continue;
    selected.push(...indices.slice(card * 6, card * 6 + 6));
    for (let axis = 0; axis < 3; axis++) {
      let center = 0;
      for (let v = 0; v < 4; v++) center += result[(card * 4 + v) * 3 + axis] / 4;
      for (let v = 0; v < 4; v++) {
        const at = (card * 4 + v) * 3 + axis;
        result[at] = center + (result[at] - center) * cardScale;
      }
    }
  }
  return { indices: Uint32Array.from(selected), positions: result };
}

const reduce = (indices, positions, options) => options.leafCards
  ? thinLeafCards(indices, positions, options)
  : { indices: simplifyIndices(indices, positions, options), positions };

// Renumbers indices in place; returns the old-to-new vertex map and the vertex count.
function compact(indices) {
  const [remap, count] = MeshoptSimplifier.compactMesh(indices);
  return { count, pick: (source, width) => {
    const result = new source.constructor(count * width);
    for (let v = 0; v < source.length / width; v++) if (remap[v] < count) {
      for (let k = 0; k < width; k++) result[remap[v] * width + k] = source[v * width + k];
    }
    return result;
  } };
}

/** simplifyMesh(mesh, { leafCards = false, ...simplifyIndices or thinLeafCards options }) -> mesh: a reduced copy of addMesh data without unused vertices. */
export function simplifyMesh(mesh, options = {}) {
  const vertices = mesh.positions.length / 3;
  const { indices, positions } = reduce(Uint32Array.from(mesh.indices), Float32Array.from(mesh.positions), options);
  const { pick } = compact(indices);
  const result = { ...mesh, indices, positions: pick(positions, 3) };
  for (const key of ['normals', 'uvs', 'colors']) if (mesh[key]) result[key] = pick(mesh[key], mesh[key].length / vertices);
  return result;
}

/** simplifyPrimitive(gltf, views, primitive, { overwriteShared = false, ...simplifyMesh options }) -> void: simplifyMesh for one primitive of a loaded file, in place. Shared accessors are split unless overwriteShared is set. */
export function simplifyPrimitive(gltf, views, primitive, { overwriteShared = false, ...options } = {}) {
  if (primitive.targets) throw new Error('Cannot simplify a primitive with morph targets');
  const source = readAccessor(gltf, views, primitive.attributes.POSITION);
  const { indices, positions } = reduce(Uint32Array.from(readAccessor(gltf, views, primitive.indices)), source, options);
  const { pick, count } = compact(indices);
  const store = (owner, key, data, length) => {
    let accessor = gltf.accessors[owner[key]];
    if (!overwriteShared) {
      const uses = gltf.meshes.flatMap(m => m.primitives).flatMap(p => [...Object.values(p.attributes), p.indices]);
      if (uses.filter(id => id === owner[key]).length > 1) {
        accessor = structuredClone(accessor);
        owner[key] = gltf.accessors.push(accessor) - 1;
      }
      if (gltf.accessors.filter(a => a.bufferView === accessor.bufferView).length > 1) {
        accessor.bufferView = gltf.bufferViews.push({ ...gltf.bufferViews[accessor.bufferView] }) - 1;
      }
    }
    views[accessor.bufferView] = bufferOf(data);
    delete accessor.byteOffset;
    delete gltf.bufferViews[accessor.bufferView].byteStride;
    accessor.count = length;
    return accessor;
  };
  for (const [name, id] of Object.entries(primitive.attributes)) {
    const width = widths[gltf.accessors[id].type];
    const values = pick(name === 'POSITION' ? positions : readAccessor(gltf, views, id), width);
    const attribute = store(primitive.attributes, name, values, count);
    if (attribute.min) Object.assign(attribute, bounds(values, width));
  }
  const Indices = arrays[gltf.accessors[primitive.indices].componentType];
  const index = store(primitive, 'indices', new Indices(indices), indices.length);
  delete index.min; delete index.max;
}

function bounds(values, width) {
  const min = Array(width).fill(Infinity), max = Array(width).fill(-Infinity);
  for (let i = 0; i < values.length; i++) {
    min[i % width] = Math.min(min[i % width], values[i]);
    max[i % width] = Math.max(max[i % width], values[i]);
  }
  return { min, max };
}

function visitTextures(value, visit) {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (key === 'extras') continue;
    if (/texture$/i.test(key) && Number.isInteger(child?.index)) visit(child);
    visitTextures(child, visit);
  }
}
function extensionNames(value, found = new Set()) {
  if (!value || typeof value !== 'object') return found;
  for (const [key, child] of Object.entries(value)) {
    if (key === 'extras') continue;
    if (key === 'extensions') for (const name of Object.keys(child)) found.add(name);
    extensionNames(child, found);
  }
  return found;
}

/**
 * createGlb() -> builder. Ids are glTF indices, so they can be used in raw gltf edits too.
 * addMaterial(material) -> id: a glTF material definition without textures.
 * copyMaterials(gltf, views, names?) -> Map<name, id>: named materials (all by default) with their textures, each copied once.
 * addMesh({ name?, extras?, positions, normals?, uvs?, colors?, indices, material? }) -> id: or primitives: [...] in place of one set of arrays. Colours are linear RGB or RGBA; Uint8Array and Uint16Array are normalized.
 * addNode({ name?, parent?, mesh?, translation?, rotation?, scale?, matrix?, extras? }) -> id: parent and mesh are ids; extras become userData.
 * build() -> { gltf, views }: input for writeGlb or packGlb; call it once, after the last add.
 */
export function createGlb() {
  const gltf = { asset: { version: '2.0', generator: 'portfolio game tools' }, scene: 0, scenes: [{ nodes: [] }], nodes: [],
    // loadGeometryGLB expects this array even when a file has no materials.
    materials: [], meshes: [], textures: [], images: [], samplers: [], accessors: [], bufferViews: [], buffers: [] };
  const views = [], copies = new Map();
  const add = (list, item) => gltf[list].push(item) - 1;
  const addView = (data, extra) => {
    views.push(data);
    return add('bufferViews', { buffer: 0, byteLength: data.length, ...extra });
  };
  const addAccessor = (array, type, target, extra) => add('accessors', {
    bufferView: addView(bufferOf(array), { target }), componentType: +Object.keys(arrays).find(key => array instanceof arrays[key]),
    count: array.length / widths[type], type, ...extra });

  function addColors(colors, vertices) {
    const width = colors.length / vertices;
    if (!(colors instanceof Uint8Array || colors instanceof Uint16Array)) return addAccessor(Float32Array.from(colors), `VEC${width}`, 34962);
    let data = colors.slice();
    if (width === 3) {
      // Three small components would break the 4-byte vertex alignment glTF requires.
      data = new colors.constructor(vertices * 4).fill(2 ** (8 * colors.BYTES_PER_ELEMENT) - 1);
      for (let v = 0; v < vertices; v++) data.set(colors.subarray(v * 3, v * 3 + 3), v * 4);
    }
    return addAccessor(data, 'VEC4', 34962, { normalized: true });
  }
  function addPrimitive({ positions, normals, uvs, colors, indices, material }, label) {
    const fail = reason => { throw new Error(`Mesh "${label ?? ''}": ${reason}`); };
    const vertices = positions.length / 3;
    if (!Number.isInteger(vertices)) fail('positions must hold three values per vertex');
    if (!indices.length || indices.length % 3) fail('indices must describe at least one whole triangle');
    if (!indices.every(i => Number.isInteger(i) && i >= 0 && i < vertices)) fail('index out of range');
    for (const [key, values, allowed] of [['positions', positions, [3]], ['normals', normals, [3]], ['uvs', uvs, [2]], ['colors', colors, [3, 4]]]) {
      if (!values) continue;
      if (!allowed.includes(values.length / vertices)) fail(`${key} do not match the vertex count`);
      if (!values.every(Number.isFinite)) fail(`${key} must be finite`);
    }
    const points = Float32Array.from(positions), attributes = { POSITION: addAccessor(points, 'VEC3', 34962, bounds(points, 3)) };
    if (normals) attributes.NORMAL = addAccessor(Float32Array.from(normals), 'VEC3', 34962);
    if (uvs) attributes.TEXCOORD_0 = addAccessor(Float32Array.from(uvs), 'VEC2', 34962);
    if (colors) attributes.COLOR_0 = addColors(colors, vertices);
    // 65535 is reserved as the 16-bit primitive restart value.
    const Indices = vertices <= 65535 ? Uint16Array : Uint32Array;
    return { attributes, indices: addAccessor(Indices.from(indices), 'SCALAR', 34963), ...(material !== undefined && { material }) };
  }
  function copyTexture(source, sourceViews, id, cache) {
    const once = (kind, key, make) => {
      const name = `${kind}:${key}`;
      if (!cache.has(name)) cache.set(name, make());
      return cache.get(name);
    };
    const copyImage = image => once('image', image, () => {
      const copy = structuredClone(source.images[image]);
      if (copy.bufferView !== undefined) copy.bufferView = addView(Buffer.from(sourceViews[copy.bufferView]));
      return add('images', copy);
    });
    return once('texture', id, () => {
      const texture = structuredClone(source.textures[id]);
      if (texture.source !== undefined) texture.source = copyImage(texture.source);
      // EXT_texture_webp and similar extensions name their own image.
      for (const extension of Object.values(texture.extensions ?? {})) if (extension.source !== undefined) extension.source = copyImage(extension.source);
      if (texture.sampler !== undefined) {
        const sampler = texture.sampler;
        texture.sampler = once('sampler', sampler, () => add('samplers', structuredClone(source.samplers[sampler])));
      }
      return add('textures', texture);
    });
  }

  return {
    addMaterial: material => add('materials', structuredClone(material)),
    copyMaterials(source, sourceViews, names = (source.materials ?? []).map(m => m.name)) {
      if (!copies.has(source)) copies.set(source, new Map());
      const cache = copies.get(source), result = new Map();
      for (const name of names) {
        const id = (source.materials ?? []).findIndex(m => m.name === name);
        if (id < 0) throw new Error(`Material "${name}" is not in the source file`);
        if (!cache.has(`material:${id}`)) {
          const material = structuredClone(source.materials[id]);
          visitTextures(material, ref => { ref.index = copyTexture(source, sourceViews, ref.index, cache); });
          cache.set(`material:${id}`, add('materials', material));
        }
        result.set(name, cache.get(`material:${id}`));
      }
      return result;
    },
    addMesh: ({ name, extras, primitives, ...single }) => add('meshes', { ...(name && { name }),
      primitives: (primitives ?? [single]).map(p => addPrimitive(p, name)), ...(extras && { extras }) }),
    addNode({ parent, ...node }) {
      const id = add('nodes', node);
      if (parent === undefined) gltf.scenes[0].nodes.push(id);
      else (gltf.nodes[parent].children ??= []).push(id);
      return id;
    },
    build() {
      for (const key of ['nodes', 'meshes', 'textures', 'images', 'samplers', 'accessors', 'bufferViews']) if (!gltf[key].length) delete gltf[key];
      if (!gltf.scenes[0].nodes.length) delete gltf.scenes[0].nodes;
      const used = [...extensionNames([gltf.materials, gltf.textures])];
      if (used.length) gltf.extensionsUsed = used;
      return { gltf, views };
    },
  };
}
