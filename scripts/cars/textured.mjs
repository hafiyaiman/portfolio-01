// What the converters of cars with pictures on them share.
import { MeshoptSimplifier } from 'meshoptimizer';

/** One mesh from many, without corners that are the same twice. */
export function join(meshes, textured) {
  const spots = new Map(), positions = [], normals = [], uvs = [], indices = [];
  for (const mesh of meshes) for (const v of mesh.indices) {
    const p = mesh.positions.subarray(v * 3, v * 3 + 3), n = mesh.normals.subarray(v * 3, v * 3 + 3), uv = mesh.uvs.subarray(v * 2, v * 2 + 2);
    const key = `${[...p].map(x => Math.round(x * 1e4))} ${[...n].map(x => Math.round(x * 20))} ${textured ? [...uv].map(x => Math.round(x * 8192)) : ''}`;
    if (!spots.has(key)) { spots.set(key, positions.length / 3); positions.push(...p); normals.push(...n); uvs.push(...uv); }
    indices.push(spots.get(key));
  }
  const whole = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3);
    if (a !== b && b !== c && c !== a) whole.push(a, b, c);
  }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), ...(textured && { uvs: Float32Array.from(uvs) }), indices: Uint32Array.from(whole) };
}

export function simplified({ positions, normals, uvs, indices }, error, bend, tiled) {
  const count = positions.length / 3, width = uvs ? 5 : 3, values = new Float32Array(count * width), scale = MeshoptSimplifier.getScale(positions, 3);
  for (let v = 0; v < count; v++) { values.set(normals.subarray(v * 3, v * 3 + 3), v * width); if (uvs) values.set(uvs.subarray(v * 2, v * 2 + 2), v * width + 3); }
  // A place on the livery that is off by a hundredth is two centimetres of paint. Repeated patterns may slip more.
  const weights = [bend, bend, bend, ...(uvs ? [tiled ? 0.002 : 0.5, tiled ? 0.002 : 0.5] : [])].map(weight => weight / scale);
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, values, width, weights, null, 3, error, ['ErrorAbsolute', 'Prune']);
  const [remap, size] = MeshoptSimplifier.compactMesh(kept), pick = (source, n) => {
    const result = new Float32Array(size * n);
    for (let v = 0; v < remap.length; v++) if (remap[v] < size) result.set(source.subarray(v * n, v * n + n), remap[v] * n);
    return result;
  };
  return { positions: pick(positions, 3), normals: pick(normals, 3), ...(uvs && { uvs: pick(uvs, 2) }), indices: kept };
}

/** Cuts triangles along a convex outline, clockwise on the picture. Returns what lies within it and the rest. */
export function cut(mesh, outline) {
  const { positions, normals, uvs, indices } = mesh, within = [], rest = [];
  const corner = v => [...positions.subarray(v * 3, v * 3 + 3), ...normals.subarray(v * 3, v * 3 + 3), ...uvs.subarray(v * 2, v * 2 + 2)];
  const put = (list, shape) => { for (let i = 2; i < shape.length; i++) list.push(shape[0], shape[i - 1], shape[i]); };
  for (let t = 0; t < indices.length; t += 3) {
    let inside = Array.from(indices.slice(t, t + 3), corner);
    for (let e = 0; e < outline.length && inside.length; e++) {
      const [a, b] = [outline[e], outline[(e + 1) % outline.length]], side = p => (b[0] - a[0]) * (p[7] - a[1]) - (b[1] - a[1]) * (p[6] - a[0]);
      const kept = [], off = [];
      inside.forEach((p, i) => {
        const q = inside[(i + 1) % inside.length], from = side(p), to = side(q);
        (from >= 0 ? kept : off).push(p);
        if (from >= 0 !== to >= 0) {
          const middle = p.map((x, d) => x + (q[d] - x) * from / (from - to));
          kept.push(middle);
          off.push(middle);
        }
      });
      put(rest, off);
      inside = kept.length > 2 ? kept : [];
    }
    put(within, inside);
  }
  return [within, rest].map(list => ({ ...mesh, positions: Float32Array.from(list.flatMap(p => p.slice(0, 3))), normals: Float32Array.from(list.flatMap(p => p.slice(3, 6))), uvs: Float32Array.from(list.flatMap(p => p.slice(6))), indices: Uint32Array.from(list.keys()) }));
}

/** Four triangles for each, bent to the shape that the normals describe, so that wheels and arches are round. Edges where the shading
 * breaks stay straight on both sides, so no gap opens. */
export function rounded(meshes) {
  const spot = (mesh, v) => [0, 1, 2].map(d => Math.round(mesh.positions[v * 3 + d] * 2e4)).join();
  const edges = new Map(), at = (mesh, v, from, n) => Array.from(mesh[from].subarray(v * n, v * n + n));
  const each = visit => { for (const mesh of meshes) for (let t = 0; t < mesh.indices.length; t += 3) for (let e = 0; e < 3; e++) visit(mesh, mesh.indices[t + e], mesh.indices[t + (e + 1) % 3]); };
  const keyOf = (mesh, a, b) => { const [p, q] = [spot(mesh, a), spot(mesh, b)]; return p < q ? [`${p} ${q}`, a, b] : [`${q} ${p}`, b, a]; };
  each((mesh, a, b) => {
    const [key, from, to] = keyOf(mesh, a, b), normals = [...at(mesh, from, 'normals', 3), ...at(mesh, to, 'normals', 3)], known = edges.get(key);
    if (!known) { edges.set(key, { normals, count: 1, smooth: true, p: at(mesh, from, 'positions', 3), q: at(mesh, to, 'positions', 3) }); return; }
    known.count++;
    for (const d of [0, 3]) if (normals[d] * known.normals[d] + normals[d + 1] * known.normals[d + 1] + normals[d + 2] * known.normals[d + 2] < 0.98) known.smooth = false;
  });
  for (const edge of edges.values()) {
    const { p, q, normals: n, smooth, count } = edge, way = q.map((x, d) => x - p[d]), dot = d => way[0] * n[d] + way[1] * n[d + 1] + way[2] * n[d + 2];
    edge.middle = p.map((x, d) => (x + q[d]) / 2);
    const [a, b] = [dot(0), dot(3)], length = Math.hypot(...way), facing = n[0] * n[3] + n[1] * n[4] + n[2] * n[5];
    // The middle of the curve of a PN triangle. Normals far apart mean a corner, not a curve.
    if (!smooth || count < 2 || facing < 0.5) continue;
    const out = [0, 1, 2].map(d => (-a * n[d] + b * n[d + 3]) / 8 * -1), far = Math.hypot(...out);
    if (far < length * 0.12) edge.middle = edge.middle.map((x, d) => x - out[d]);
  }
  return meshes.map(mesh => {
    const positions = [...mesh.positions], normals = [...mesh.normals], uvs = [...mesh.uvs], indices = [], made = new Map();
    const middle = (a, b) => {
      const pair = a < b ? `${a} ${b}` : `${b} ${a}`;
      if (!made.has(pair)) {
        const n = [0, 1, 2].map(d => mesh.normals[a * 3 + d] + mesh.normals[b * 3 + d]), length = Math.hypot(...n) || 1;
        made.set(pair, positions.length / 3);
        positions.push(...edges.get(keyOf(mesh, a, b)[0]).middle);
        normals.push(...n.map(x => x / length));
        uvs.push((mesh.uvs[a * 2] + mesh.uvs[b * 2]) / 2, (mesh.uvs[a * 2 + 1] + mesh.uvs[b * 2 + 1]) / 2);
      }
      return made.get(pair);
    };
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [a, b, c] = mesh.indices.subarray(t, t + 3), [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
      indices.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    return { ...mesh, positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), indices: Uint32Array.from(indices) };
  });
}
