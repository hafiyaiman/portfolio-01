import { BufferAttribute, DoubleSide, FramebufferTexture, Frustum, HalfFloatType, LinearFilter, Matrix4, Mesh, PerspectiveCamera, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type BufferGeometry, type Camera, type Object3D, type Scene, type WebGLRenderer } from "three";
import { keepsLight, overlays } from "../graphics/picture.ts";
import { streetLamps } from "../hunt/darkLamps.ts";
import { highBeams } from "../multiplayer/friendLights.ts";
import { OCCLUDED_LAYER } from "../world/terrainOcclusion.ts";
import { aimMirror, dazzleOf, paneOf, PANES, type PaneName } from "./mirrorView.ts";

const FAR = 600;

const glass = () => new ShaderMaterial({
  name: "Cockpit mirror picture", toneMapped: false,
  uniforms: { uPicture: { value: null }, uAt: { value: new Vector2(0.5, 0.5) }, uDazzle: { value: 0 }, uAspect: { value: 1 }, uMost: { value: 1 } },
  vertexShader: "varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  // A high beam from behind: a hot core, a broad veil, and a faint streak where the glass was wiped.
  fragmentShader: /* glsl */ `
uniform sampler2D uPicture;
uniform vec2 uAt;
uniform float uDazzle, uAspect, uMost;
varying vec2 vAt;
void main() {
  vec3 seen = texture2D(uPicture, vAt).rgb * vec3(0.86, 0.9, 0.91);
  vec2 off = (vAt - uAt) * vec2(uAspect, 1.0);
  float away = dot(off, off), light = 1.5 * exp(-away * 45.0) + 0.16 * exp(-away * 3.0) + 0.3 * exp(-off.y * off.y * 300.0 - off.x * off.x * 2.0) + 0.025;
  gl_FragColor = vec4(min(seen + uDazzle * light * vec3(1.0, 0.94, 0.83), vec3(uMost)), 1.0);
}`,
});

type Pane = { name: PaneName; mesh: Mesh<BufferGeometry, ShaderMaterial>; camera: PerspectiveCamera; position: Vector3; turn: PerspectiveCamera["quaternion"]; wide: number; tall: number; light: WebGLRenderTarget | null; copy: FramebufferTexture | null; drawn: boolean };
const view = new Matrix4(), frustum = new Frustum();

/**
 * Makes the cockpit's mirrors work. Each has a camera behind its glass (mirrorView.ts). One of those in sight is drawn at a time.
 * Like the mirror of a hunt they are drawn the way the present quality draws: as light, or on the canvas before the real picture covers it.
 */
export class CockpitMirrors {
  readonly panes: Pane[] = [];
  private next = 0;
  private wait = 0;

  /** `source` is the mesh with the glass of all mirrors, `car` what it stands in, and `eye` the driver's in that. */
  constructor(source: Mesh, car: Object3D, eye: Vector3) {
    car.updateWorldMatrix(true, true);
    const inCar = new Matrix4().copy(car.matrixWorld).invert().multiply(source.matrixWorld), { index, attributes: { position, normal } } = source.geometry;
    const sorted = new Map<PaneName, number[]>(), at = new Vector3(), normals = new Matrix4().copy(inCar).invert().transpose();
    const corner = (i: number) => index ? index.getX(i) : i, count = index?.count ?? position.count;
    for (let i = 0; i < count; i += 3) {
      const name = paneOf([0, 1, 2].reduce((sum, k) => sum + at.fromBufferAttribute(position, corner(i + k)).applyMatrix4(inCar).x / 3, 0));
      sorted.set(name, [...(sorted.get(name) ?? []), corner(i), corner(i + 1), corner(i + 2)]);
    }
    for (const [name, corners] of sorted) {
      const { way, curve, clear, pixels } = PANES[name], used = [...new Set(corners)], facing = new Vector3();
      const points = used.map(v => new Vector3().fromBufferAttribute(position, v).applyMatrix4(inCar));
      for (const v of used) facing.add(at.fromBufferAttribute(normal, v).transformDirection(normals));
      const { position: from, turn, away, aspect, fov, uvs } = aimMirror(points, facing, eye, new Vector3(...way).normalize(), curve);
      const geometry = source.geometry.clone(), all = new Float32Array(position.count * 2);
      used.forEach((v, i) => all.set(uvs.subarray(i * 2, i * 2 + 2), v * 2));
      geometry.setAttribute("uv", new BufferAttribute(all, 2));
      geometry.setIndex(corners);
      geometry.computeBoundingSphere();
      const mesh = new Mesh(geometry, glass()), camera = new PerspectiveCamera(fov, aspect, away + clear, FAR);
      mesh.name = `Mirror ${name}`;
      mesh.material.uniforms.uAspect.value = aspect;
      // The car's own door glass lies in the same place.
      Object.assign(mesh.material, { side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
      mesh.position.copy(source.position);
      mesh.quaternion.copy(source.quaternion);
      mesh.scale.copy(source.scale);
      camera.layers.enable(OCCLUDED_LAYER);
      source.parent!.add(mesh);
      this.panes.push({ name, mesh, camera, position: from, turn, wide: pixels, tall: Math.round(pixels / aspect), light: null, copy: null, drawn: false });
    }
    source.visible = false;
  }

  /** `car` stands where the eye's place is counted from. `every` is the least time between two pictures, in seconds. */
  draw(gl: WebGLRenderer, scene: Scene, page: { width: number; height: number }, eye: Camera, car: Object3D, dt: number, every: number) {
    car.updateWorldMatrix(true, true);
    eye.updateMatrixWorld();
    frustum.setFromProjectionMatrix(view.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
    const seen = this.panes.filter(({ mesh }) => frustum.intersectsObject(mesh)), light = keepsLight(gl);
    for (const pane of seen) {
      pane.camera.position.copy(pane.position).applyMatrix4(car.matrixWorld);
      car.getWorldQuaternion(pane.camera.quaternion).multiply(pane.turn);
      pane.camera.updateMatrixWorld();
      const { uAt, uDazzle, uMost } = pane.mesh.material.uniforms, { x, y, strength } = dazzleOf(pane.camera, highBeams);
      if (strength > 0) uAt.value.set(x, y);
      // The eye needs a moment to get over it.
      uDazzle.value += (strength - uDazzle.value) * (1 - Math.exp(-(strength > uDazzle.value ? 30 : 6) * Math.min(dt, 0.1)));
      uMost.value = light ? 12 : 1;
    }
    this.wait -= dt;
    const empty = seen.find(({ drawn, light: kept }) => !drawn || light !== !!kept);
    if (!seen.length || (this.wait > 0 && !empty)) return;
    this.wait = Math.max(0, this.wait + every);
    this.picture(gl, scene, page, empty ?? seen[this.next++ % seen.length], light);
  }

  private picture(gl: WebGLRenderer, scene: Scene, page: { width: number; height: number }, pane: Pane, light: boolean) {
    const { camera, mesh } = pane, { uPicture } = mesh.material.uniforms, ratio = gl.getPixelRatio();
    const share = light ? 1 : Math.min(1, gl.domElement.width / pane.wide, gl.domElement.height / pane.tall), wide = Math.floor(pane.wide * share), tall = Math.floor(pane.tall * share);
    if (light) {
      pane.copy?.dispose();
      pane.copy = null;
      uPicture.value = (pane.light ??= new WebGLRenderTarget(wide, tall, { type: HalfFloatType, samples: 2 })).texture;
    } else {
      pane.light?.dispose();
      pane.light = null;
      if (pane.copy?.image.width !== wide || pane.copy.image.height !== tall) {
        pane.copy?.dispose();
        pane.copy = new FramebufferTexture(wide, tall);
        pane.copy.minFilter = pane.copy.magFilter = LinearFilter;
      }
      uPicture.value = pane.copy;
    }
    // The lamps are sized for the whole picture.
    const tallness = streetLamps.current?.material.uniforms.uTall, before = tallness?.value, shadows = gl.shadowMap.autoUpdate, over = [...overlays].filter(({ visible }) => visible);
    if (tallness) tallness.value = tall / 2;
    gl.shadowMap.autoUpdate = false;
    for (const thing of over) thing.visible = false;
    for (const each of this.panes) each.mesh.visible = false;
    const target = gl.getRenderTarget();
    try {
      if (light) {
        gl.setRenderTarget(pane.light);
        gl.render(scene, camera);
      } else {
        gl.setViewport(0, 0, wide / ratio, tall / ratio);
        gl.setScissor(0, 0, wide / ratio, tall / ratio);
        gl.setScissorTest(true);
        gl.render(scene, camera);
        gl.copyFramebufferToTexture(pane.copy!);
      }
      pane.drawn = true;
    } finally {
      if (light) gl.setRenderTarget(target);
      else {
        gl.setScissorTest(false);
        gl.setViewport(0, 0, page.width, page.height);
        gl.setScissor(0, 0, page.width, page.height);
      }
      for (const each of this.panes) each.mesh.visible = true;
      for (const thing of over) thing.visible = true;
      gl.shadowMap.autoUpdate = shadows;
      if (tallness) tallness.value = before;
    }
  }

  dispose() {
    for (const { mesh, light, copy } of this.panes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      light?.dispose();
      copy?.dispose();
    }
  }
}
