import { FILM, pictureUniforms } from "../graphics/film.ts";
import { keepsLight, overlays } from "../graphics/picture.ts";
import { FramebufferTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type Quaternion, type Scene, type WebGLRenderer } from "three";
import { streetLamps } from "./darkLamps.ts";
import { OCCLUDED_LAYER } from "../world/terrainOcclusion.ts";

/** Pixels of the page. HuntHud.module.css keeps the same place free. */
export const mirrorBox = (width: number, height: number) => {
  const low = height <= 480, wide = Math.round(Math.min(width * (low ? 0.32 : 0.4), 380));
  return { width: wide, height: Math.round(wide / 3.6), top: low ? 6 : 10 };
};

/** Metres that it shows. Behind that the night is black, and drawing it would cost for nothing. */
const FAR = 190;
const UP = new Vector3(0, 1, 0), back = new Vector3(), look = new Vector3(), turn = new Matrix4();

/** The mirror over the windscreen. The way back is drawn small on the canvas before the real picture is, and copied from there,
 * because a render target would need another shader for every material. Where the real picture is kept as light, the shaders are
 * those for a render target, and the mirror has one of its own. */
export class Mirror {
  readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly camera = new PerspectiveCamera(17, 3.6, 0.3, FAR);
  private picture: FramebufferTexture | null = null;
  private light: WebGLRenderTarget | null = null;
  private wait = 0;
  private readonly towards = new Vector3();
  private fresh = true;

  constructor() {
    this.camera.layers.enable(OCCLUDED_LAYER);
    const material = new ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { ...pictureUniforms, uPicture: { value: null }, uBox: { value: [0, 0, 0, 0] }, uSize: { value: new Vector2(1, 1) } },
      vertexShader: /* glsl */ `
uniform vec4 uBox;
varying vec2 vAt;
void main() { vAt = uv; gl_Position = vec4(uBox.xy + uv * uBox.zw, 0.0, 1.0); }`,
      // The frame is grained black plastic with a little light on its upper edge. The glass is dark towards the rim.
      fragmentShader: /* glsl */ `
uniform sampler2D uPicture;
uniform vec2 uSize;
uniform float uAsLight;
${FILM}
varying vec2 vAt;
float box(vec2 at, vec2 half_, float round_) { vec2 d = abs(at) - half_ + round_; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - round_; }
float grain(vec2 at) { return fract(sin(dot(floor(at), vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 at = (vAt - 0.5) * uSize, half_ = uSize * 0.5;
  float edge = box(at, half_, half_.y * 0.5), rim = 5.0, glass = smoothstep(0.7, -0.7, edge + rim);
  vec3 view = texture2D(uPicture, vec2(1.0 - vAt.x, vAt.y)).rgb;
  if (uAsLight > 0.5) {
    // Hunts are at night, for which the picture behind it is exposed longer as well.
    view = film(view * 1.5);
    view = mix(1.055 * pow(view, vec3(1.0 / 2.4)) - 0.055, view * 12.92, vec3(lessThanEqual(view, vec3(0.0031308))));
  }
  vec3 seen = view * vec3(0.94, 0.99, 1.04) * (0.55 + 0.45 * smoothstep(0.0, -26.0, edge + rim)) + 0.012;
  vec3 plastic = vec3(0.055) + 0.03 * grain(at * 1.5) + 0.13 * smoothstep(half_.y - 3.5, half_.y, at.y);
  gl_FragColor = vec4(mix(plastic, seen, glass), smoothstep(0.7, -0.7, edge));
}`,
    });
    this.quad = new Mesh(new PlaneGeometry(1, 1), material);
    this.quad.frustumCulled = false;
    this.quad.renderOrder = 10_000;
  }

  /** Turns there at once instead of slowly. */
  snap() { this.fresh = true; }

  show(on: boolean) {
    // Here and not in the constructor: React may take a component apart and use its mirror again.
    overlays.add(this.quad);
    this.quad.visible = on;
  }

  /** `rear` is how far the car's collision block reaches behind its middle. The eye is 0.35 m farther back, past every bumper: from inside the boot one would see nothing on a bend. Turns towards `behind`, or a bend would show nothing but the hillside. It is drawn again after `every` seconds. `ready` is called with the mirror's camera before anything is drawn. */
  draw(gl: WebGLRenderer, scene: Scene, page: { width: number; height: number }, car: Vector3, rotation: Quaternion, rear: number, behind: Vector3, dt: number, every: number, ready: (eye: PerspectiveCamera) => void) {
    const { width, height, top } = mirrorBox(page.width, page.height), { uniforms } = this.quad.material;
    uniforms.uBox.value = [-width / page.width, 1 - 2 * (top + height) / page.height, 2 * width / page.width, 2 * height / page.height];
    uniforms.uSize.value.set(width, height);
    const wide = Math.floor(width * gl.getPixelRatio()), tall = Math.floor(height * gl.getPixelRatio());
    this.wait -= dt;
    const light = keepsLight(gl);
    if (this.wait > 0 && (light ? this.light?.width : this.picture?.image.width) === wide) return;
    this.wait = Math.max(0, this.wait + every);
    if (light) {
      this.light ??= new WebGLRenderTarget(wide, tall, { type: HalfFloatType });
      this.light.setSize(wide, tall);
      uniforms.uPicture.value = this.light.texture;
    } else if (this.picture?.image.width !== wide || this.picture.image.height !== tall) {
      this.picture?.dispose();
      this.picture = new FramebufferTexture(wide, tall);
      this.picture.minFilter = this.picture.magFilter = LinearFilter;
    }
    if (!light) uniforms.uPicture.value = this.picture;

    const { camera } = this;
    back.set(0, 0, -1).applyQuaternion(rotation);
    camera.position.copy(car).addScaledVector(back, rear + 0.35).addScaledVector(UP, 0.75);
    look.copy(behind).sub(camera.position).normalize();
    // Never forwards past the player's own car.
    if (look.dot(back) < 0.3) look.copy(back);
    this.towards.lerp(look, this.fresh ? 1 : 0.12).normalize();
    this.fresh = false;
    look.copy(camera.position).add(this.towards);
    camera.quaternion.setFromRotationMatrix(turn.lookAt(camera.position, look, UP));
    camera.updateMatrixWorld();
    ready(camera);

    // The lamps are sized for the whole picture.
    const tallness = streetLamps.current?.material.uniforms.uTall, before = tallness?.value, shadows = gl.shadowMap.autoUpdate;
    if (tallness) tallness.value = tall / 2;
    gl.shadowMap.autoUpdate = false;
    this.quad.visible = false;
    if (light) {
      const target = gl.getRenderTarget();
      gl.setRenderTarget(this.light);
      gl.render(scene, camera);
      gl.setRenderTarget(target);
    } else {
      gl.setViewport(0, 0, width, height);
      gl.setScissor(0, 0, width, height);
      gl.setScissorTest(true);
      gl.render(scene, camera);
      gl.copyFramebufferToTexture(this.picture!);
      gl.setScissorTest(false);
      gl.setViewport(0, 0, page.width, page.height);
      gl.setScissor(0, 0, page.width, page.height);
    }
    this.quad.visible = true;
    gl.shadowMap.autoUpdate = shadows;
    if (tallness) tallness.value = before;
  }

  dispose() {
    this.picture?.dispose();
    this.light?.dispose();
    overlays.delete(this.quad);
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
