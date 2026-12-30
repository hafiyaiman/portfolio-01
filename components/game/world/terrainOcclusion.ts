import { Box3, Frustum, Matrix4, Vector3, type BufferGeometry, type Camera } from "three";

/** Hidden from the driving camera, but still visible in the rear-view mirror. */
export const OCCLUDED_LAYER = 2;
const WIDTH = 80, HEIGHT = 45, TILES = WIDTH * HEIGHT;
const DEPTH_MARGIN = 0.5; // Metres in front of the target's nearest corner.

export class Occluder {
  readonly points: Float64Array;
  readonly faces: Uint8Array;
  readonly neighbours: Int32Array;
  readonly bounds: Box3;
  readonly position;
  readonly index;

  constructor(geometry: BufferGeometry) {
    this.position = geometry.getAttribute("position");
    this.index = geometry.getIndex()!.array;
    this.points = new Float64Array(this.position.count * 3);
    this.faces = new Uint8Array(this.index.length / 3);
    geometry.computeBoundingBox();
    this.bounds = geometry.boundingBox!;
    // Only oppositely directed shared edges can be interior to a front-facing patch.
    const edges = new Map<number, number>();
    const count = this.position.count;
    this.neighbours = new Int32Array(this.index.length).fill(-1);
    for (let i = 0; i < this.index.length; i++) {
      const face = i - i % 3, a = this.index[i], b = this.index[face + (i + 1) % 3];
      const other = edges.get(b * count + a);
      if (other !== undefined) {
        this.neighbours[other] = face / 3;
        this.neighbours[i] = Math.floor(other / 3);
        edges.delete(b * count + a);
      } else edges.set(a * count + b, i);
    }
  }
}

/** Software depth buffer. A tile counts only if opaque geometry covers its entire
 * area. Doubtful tiles (silhouettes, holes and near-plane crossings) stay open. */
export class TerrainOcclusion {
  private readonly clip = new Matrix4();
  private readonly frustum = new Frustum();
  private readonly depth = new Float64Array(TILES);
  private readonly patchDepth = new Float64Array(TILES);
  private readonly covered = new Uint8Array(TILES);
  private readonly boundary = new Uint8Array(TILES);
  private readonly point = new Float64Array(3);
  readonly eye = new Vector3();

  begin(camera: Camera) {
    camera.updateWorldMatrix(true, false);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.clip);
    this.depth.fill(Infinity);
  }

  inView(bounds: Box3) {
    return this.frustum.intersectsBox(bounds);
  }

  private project(x: number, y: number, z: number, out: Float64Array, at: number) {
    const m = this.clip.elements;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    const depth = m[2] * x + m[6] * y + m[10] * z + m[14];
    out[at + 2] = w > 0 && depth > -w ? w : 0;
    out[at] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * WIDTH / 2;
    out[at + 1] = ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w + 1) * HEIGHT / 2;
    // Occluders beyond the far plane cannot write depth.
    return depth < w;
  }

  add({ points, position, index, faces, neighbours }: Occluder) {
    this.patchDepth.fill(0);
    this.covered.fill(0);
    this.boundary.fill(0);
    for (let i = 0; i < position.count; i++) {
      if (!this.project(position.getX(i), position.getY(i), position.getZ(i), points, i * 3)) points[i * 3 + 2] = 0;
    }

    // Only front faces qualify, even for the renderer's double-sided terrain.
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
      faces[i / 3] = Number(points[a + 2] > 0 && points[b + 2] > 0 && points[c + 2] > 0 &&
        edge(points[a], points[a + 1], points[b], points[b + 1], points[c], points[c + 1]) > 1e-7);
    }

    for (let i = 0; i < index.length; i += 3) {
      if (!faces[i / 3]) continue;
      const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
      const ax = points[a], ay = points[a + 1], bx = points[b], by = points[b + 1], cx = points[c], cy = points[c + 1];
      const fromX = Math.max(0, Math.floor(Math.min(ax, bx, cx))), toX = Math.min(WIDTH - 1, Math.floor(Math.max(ax, bx, cx)));
      const fromY = Math.max(0, Math.floor(Math.min(ay, by, cy))), toY = Math.min(HEIGHT - 1, Math.floor(Math.max(ay, by, cy)));
      const depth = Math.max(points[a + 2], points[b + 2], points[c + 2]);
      const openAB = !faces[neighbours[i]], openBC = !faces[neighbours[i + 1]], openCA = !faces[neighbours[i + 2]];
      const reachAB = edgeReach(ax, ay, bx, by), reachBC = edgeReach(bx, by, cx, cy), reachCA = edgeReach(cx, cy, ax, ay);
      for (let y = fromY; y <= toY; y++) for (let x = fromX; x <= toX; x++) {
        const tile = y * WIDTH + x, mx = x + 0.5, my = y + 0.5;
        const ab = edge(ax, ay, bx, by, mx, my), bc = edge(bx, by, cx, cy, mx, my), ca = edge(cx, cy, ax, ay, mx, my);
        if (ab < -reachAB || bc < -reachBC || ca < -reachCA) continue;
        this.patchDepth[tile] = Math.max(this.patchDepth[tile], depth);
        if (ab >= 0 && bc >= 0 && ca >= 0) this.covered[tile] = 1;
        if ((openAB && Math.abs(ab) <= reachAB) ||
            (openBC && Math.abs(bc) <= reachBC) ||
            (openCA && Math.abs(ca) <= reachCA)) this.boundary[tile] = 1;
      }
    }
    for (let i = 0; i < TILES; i++) if (this.covered[i] && !this.boundary[i]) {
      this.depth[i] = Math.min(this.depth[i], this.patchDepth[i]);
    }
  }

  hides({ min, max }: Box3) {
    let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity, near = Infinity;
    // Pad the bounds to keep clipped edges and floating-point roundoff visible.
    for (const x of [min.x - 0.05, max.x + 0.05]) for (const y of [min.y - 0.05, max.y + 0.05]) for (const z of [min.z - 0.05, max.z + 0.05]) {
      this.project(x, y, z, this.point, 0);
      const [u, v, depth] = this.point;
      if (depth === 0) return false;
      left = Math.min(left, u); right = Math.max(right, u);
      bottom = Math.min(bottom, v); top = Math.max(top, v);
      near = Math.min(near, depth);
    }
    const fromX = Math.max(0, Math.floor(left)), toX = Math.min(WIDTH - 1, Math.floor(right));
    const fromY = Math.max(0, Math.floor(bottom)), toY = Math.min(HEIGHT - 1, Math.floor(top));
    if (fromX > toX || fromY > toY) return false;
    for (let y = fromY; y <= toY; y++) for (let x = fromX; x <= toX; x++) {
      if (this.depth[y * WIDTH + x] + DEPTH_MARGIN >= near) return false;
    }
    return true;
  }
}

function edge(ax: number, ay: number, bx: number, by: number, x: number, y: number) {
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
}

function edgeReach(ax: number, ay: number, bx: number, by: number) {
  return 0.500001 * (Math.abs(bx - ax) + Math.abs(by - ay));
}
