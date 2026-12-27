// Finds the triangles that can be seen from outside a model.
const CELL = 0.003, NEAR = 0.004;

/** Views from all round: level, from above, and a little from below. */
function directions() {
  const list = [[0, 1, 0]];
  for (const [height, count] of [[-0.25, 12], [0.02, 24], [0.3, 20], [0.65, 14]]) for (let i = 0; i < count; i++) {
    const turn = (i + height) / count * Math.PI * 2, flat = Math.sqrt(1 - height * height);
    list.push([flat * Math.cos(turn), height, flat * Math.sin(turn)]);
  }
  return list;
}

/** visible(parts: { positions, indices, clear? }[]) -> Uint8Array[]: 1 for each triangle seen from somewhere. Clear parts hide nothing and are always kept. */
export function visible(parts) {
  const seen = parts.map(({ indices, clear }) => new Uint8Array(indices.length / 3).fill(clear ? 1 : 0));
  for (const [dx, dy, dz] of directions()) {
    const flat = Math.hypot(dx, dz) || 1, right = dy > 0.99 ? [1, 0, 0] : [dz / flat, 0, -dx / flat];
    const up = [dy * right[2] - dz * right[1], dz * right[0] - dx * right[2], dx * right[1] - dy * right[0]];
    let lowX = Infinity, lowY = Infinity, highX = -Infinity, highY = -Infinity;
    const flatParts = parts.map(({ positions, clear }) => {
      const flat = new Float32Array(positions.length);
      if (!clear) for (let v = 0; v < positions.length; v += 3) {
        const [x, y, z] = [positions[v], positions[v + 1], positions[v + 2]];
        const a = flat[v] = (x * right[0] + y * right[1] + z * right[2]) / CELL, b = flat[v + 1] = (x * up[0] + y * up[1] + z * up[2]) / CELL;
        flat[v + 2] = x * dx + y * dy + z * dz;
        lowX = Math.min(lowX, a); highX = Math.max(highX, a); lowY = Math.min(lowY, b); highY = Math.max(highY, b);
      }
      return flat;
    });
    const width = Math.ceil(highX - lowX) + 2, height = Math.ceil(highY - lowY) + 2, depth = new Float32Array(width * height).fill(-Infinity);
    const each = (use) => parts.forEach(({ indices, clear }, part) => {
      if (clear) return;
      const p = flatParts[part];
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
        const ax = p[a] - lowX, ay = p[a + 1] - lowY, bx = p[b] - lowX, by = p[b + 1] - lowY, cx = p[c] - lowX, cy = p[c + 1] - lowY;
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3;
        // Small triangles can miss every cell middle, so the middle of the triangle always counts.
        use(part, i / 3, Math.floor(my) * width + Math.floor(mx), (p[a + 2] + p[b + 2] + p[c + 2]) / 3);
        if (Math.abs(area) < 1e-6) continue;
        const x1 = Math.ceil(Math.max(ax, bx, cx) - 0.5), y1 = Math.ceil(Math.max(ay, by, cy) - 0.5);
        for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy) + 0.5)); y < y1; y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx) + 0.5)); x < x1; x++) {
          const px = x + 0.5, py = y + 0.5;
          const u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area, w = 1 - u - v;
          if (u >= 0 && v >= 0 && w >= 0) use(part, i / 3, y * width + x, u * p[a + 2] + v * p[b + 2] + w * p[c + 2]);
        }
      }
    });
    each((part, triangle, cell, d) => { if (d > depth[cell]) depth[cell] = d; });
    each((part, triangle, cell, d) => { if (d > depth[cell] - NEAR) seen[part][triangle] = 1; });
  }
  // Keep the neighbours too, so that no gap opens between two views.
  parts.forEach(({ positions, indices, clear }, part) => {
    if (clear) return;
    const spot = v => `${Math.round(positions[v * 3] * 2e4)},${Math.round(positions[v * 3 + 1] * 2e4)},${Math.round(positions[v * 3 + 2] * 2e4)}`;
    const touched = new Set();
    seen[part].forEach((yes, t) => { if (yes) for (let k = 0; k < 3; k++) touched.add(spot(indices[t * 3 + k])); });
    for (let t = 0; t < seen[part].length; t++) if (!seen[part][t] && [0, 1, 2].some(k => touched.has(spot(indices[t * 3 + k])))) seen[part][t] = 1;
  });
  return seen;
}
