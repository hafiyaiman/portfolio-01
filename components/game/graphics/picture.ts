import {
  BufferAttribute, BufferGeometry, Camera, Color, DepthTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix3, Matrix4, Mesh, NoBlending, ShaderMaterial, UnsignedByteType,
  UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type DirectionalLight, type Object3D, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer,
} from "three";
import { air } from "./airFog.ts";
import { pictureUniforms } from "./film.ts";
import { daylight, nightUniforms } from "./nightLights.ts";
import { beamShader, CORNERS, developShader, EDGES, GLOW_DOWN, GLOW_UP, SHRINK, WHOLE } from "./pictureShaders.ts";
import type { Quality } from "./quality.ts";
import { sunlight } from "./sunlight.ts";
import { wetUniforms } from "./wetRoad.ts";

/** Whether a quality keeps the picture as light and develops it at the end. The two lowest draw straight to the screen as ever. */
export const isLight = ({ effects }: Pick<Quality, "effects">) => effects !== "low";

/** What the picture has to know of the drive. Others write it before every frame. */
export const pictureNow = {
  sun: null as DirectionalLight | null,
  noise: null as Texture | null,
  /** 0 in a tunnel, where no sun and no drops reach the eye, and 1 outside. */
  open: 1,
  rain: 0,
  /** Places and strength of the two beams, the way they shine, and the rear lights of the player's car. */
  beamAt: [new Vector4(), new Vector4()], beamWay: [new Vector3(0, 0, 1), new Vector3(0, 0, 1)], beamUp: new Vector3(0, 1, 0),
  tails: [new Vector4(), new Vector4()],
  /** From the world into the car, whose half size follows. */
  carInside: new Matrix4(), carSize: new Vector3(1.1, 1.2, 2.6),
  still: false,
};
/** Things that lie over the finished picture, such as a mirror. */
export const overlays = new Set<Object3D>();

const GLOWS = 5, camera = new Camera();
const triangle = () => new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const pass = (fragmentShader: string, uniforms: Record<string, unknown>) => new ShaderMaterial({
  vertexShader: WHOLE, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, blending: NoBlending,
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([name, value]) => [name, { value }])),
});
const target = (type: typeof HalfFloatType | typeof UnsignedByteType, mips = false) => {
  const made = new WebGLRenderTarget(1, 1, { type, depthBuffer: false, minFilter: mips ? LinearMipmapLinearFilter : LinearFilter, magFilter: LinearFilter, generateMipmaps: mips });
  return made;
};

/** What the first frames of a drive and the wet road need to know about the picture before. */
function forget() { wetUniforms.uSeenSteps.value = 0; }

class Picture {
  private readonly fine: boolean;
  private readonly main: WebGLRenderTarget;
  private readonly small = target(HalfFloatType, true);
  private readonly corners = target(UnsignedByteType);
  private readonly beams = target(HalfFloatType);
  private readonly down = Array.from({ length: GLOWS }, () => target(HalfFloatType));
  private readonly up = Array.from({ length: GLOWS - 1 }, () => target(HalfFloatType));
  private readonly seen = target(UnsignedByteType);
  private readonly mesh = new Mesh<BufferGeometry, ShaderMaterial>(triangle());
  private readonly lens = new Vector2();
  private readonly turn = new Matrix3();
  private readonly before = new Matrix4();
  private readonly texels = { full: new Vector2(), half: new Vector2() };
  private readonly nearFar = new Vector2();
  private readonly passes;
  private readonly view = new Matrix4();
  private readonly lastEye = new Vector3();
  private exposure = 1;
  private seconds = 0;
  private known = false;
  private wide = 0;
  private tall = 0;

  constructor(fine: boolean) {
    this.fine = fine;
    this.main = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: fine ? 4 : 2, minFilter: LinearFilter, magFilter: LinearFilter });
    this.main.depthTexture = new DepthTexture(1, 1, UnsignedIntType);
    this.mesh.frustumCulled = false;
    const { lens, turn, before, texels: { full, half }, main, small, corners, beams, up, seen } = this, shared = { uLens: lens };
    const beam = (sunny: boolean) => pass(beamShader(fine ? 18 : 10, sunny), {
      ...shared, uSmall: small.texture, uNoise: null, uAir: air, uTurn: turn, uSunWay: sunlight.direction, uSunLight: new Color(), uLampLight: new Color(), uLamps: nightUniforms.uLamps.value, uTails: pictureNow.tails,
      uBeamAt: pictureNow.beamAt, uBeamWay: pictureNow.beamWay, uBeamUp: pictureNow.beamUp, uReach: fine ? 110 : 70, uTurnNoise: 0, ...(sunny ? { uSunMap: null, uSunView: new Matrix4() } : {}),
    });
    this.passes = {
      shrink: pass(SHRINK, { uPicture: main.texture, uDepth: main.depthTexture, uTexel: full, uNearFar: this.nearFar }),
      corners: fine ? pass(CORNERS, { ...shared, uSmall: small.texture, uTexel: half }) : null,
      sunny: beam(true), shady: beam(false),
      glowDown: pass(GLOW_DOWN, { uFrom: null, uTexel: new Vector2(), uFirst: 0 }),
      glowUp: pass(GLOW_UP, { uFrom: null, uBase: null, uTexel: new Vector2() }),
      develop: pass(developShader(fine), {
        ...shared, uPicture: main.texture, uDepth: main.depthTexture, uNearFar: this.nearFar, uSmall: small.texture, uBeams: beams.texture, uGlow: up[0].texture, uCorners: corners.texture, uTexel: full, uHalf: half, uExposure: 1, uGlowShare: 0.1, uDrops: 0, uSeconds: 0,
        uGrade: new Vector3(1, 0, 0), uBefore: before, uCarInside: pictureNow.carInside, uTurn: turn, uCarSize: pictureNow.carSize, uBlur: 0,
      }),
      edges: pass(EDGES, { uFrom: seen.texture, uTexel: full }),
    };
  }

  /** Asks for the shaders of all passes. */
  compile(gl: WebGLRenderer) {
    const now = gl.getRenderTarget(), { edges, ...rest } = this.passes;
    gl.setRenderTarget(this.small);
    for (const material of Object.values(rest)) if (material) { this.mesh.material = material; gl.compile(this.mesh, camera); }
    gl.setRenderTarget(null);
    this.mesh.material = edges;
    gl.compile(this.mesh, camera);
    gl.setRenderTarget(now);
  }

  /** The next frame is seen from another place, so the last one tells nothing about it. */
  cut() { this.known = false; }

  /** Gives back the memory of the picture while another one is shown. */
  rest() { this.fit(1, 1); }

  private fit(width: number, height: number) {
    if (width === this.wide && height === this.tall) return;
    this.wide = width;
    this.tall = height;
    const part = (by: number) => [Math.max(1, Math.ceil(width / by)), Math.max(1, Math.ceil(height / by))] as const;
    this.main.setSize(width, height);
    this.seen.setSize(width, height);
    for (const each of [this.small, this.corners, this.beams]) each.setSize(...part(2));
    this.down.forEach((each, i) => each.setSize(...part(4 << i)));
    this.up.forEach((each, i) => each.setSize(...part(4 << i)));
    this.texels.full.set(1 / width, 1 / height);
    this.texels.half.set(1 / this.small.width, 1 / this.small.height);
    this.known = false;
  }

  private run(gl: WebGLRenderer, material: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.mesh.material = material;
    gl.setRenderTarget(to);
    gl.render(this.mesh, camera);
  }

  private glow(gl: WebGLRenderer) {
    const { glowDown, glowUp } = this.passes;
    let from = this.small;
    for (const [i, to] of this.down.entries()) {
      glowDown.uniforms.uFrom.value = from.texture;
      glowDown.uniforms.uTexel.value.set(1 / from.width, 1 / from.height);
      glowDown.uniforms.uFirst.value = i ? 0 : 1;
      this.run(gl, glowDown, to);
      from = to;
    }
    for (let i = GLOWS - 2; i >= 0; i--) {
      glowUp.uniforms.uFrom.value = from.texture;
      glowUp.uniforms.uBase.value = this.down[i].texture;
      glowUp.uniforms.uTexel.value.set(1 / from.width, 1 / from.height);
      this.run(gl, glowUp, this.up[i]);
      from = this.up[i];
    }
  }

  private airLight(gl: WebGLRenderer) {
    const { sun, noise } = pictureNow, shadow = sun?.castShadow && sunlight.shine > 0.02 ? sun.shadow : null, map = shadow?.map?.depthTexture ?? null, material = map ? this.passes.sunny : this.passes.shady, { uniforms } = material;
    uniforms.uNoise.value = noise;
    uniforms.uLampLight.value.copy(nightUniforms.uLampColor.value).multiplyScalar(5.5 * daylight.night);
    if (map && sun && shadow) {
      uniforms.uSunMap.value = map;
      uniforms.uSunView.value = shadow.matrix;
      uniforms.uSunLight.value.copy(sun.color).multiplyScalar(sun.intensity * pictureNow.open * (0.6 + 1.6 * daylight.dusk));
    }
    this.run(gl, material, this.beams);
  }

  draw(gl: WebGLRenderer, scene: Scene, eye: PerspectiveCamera, dt: number) {
    const { width, height } = gl.getDrawingBufferSize(size);
    this.fit(width, height);
    this.seconds = (this.seconds + Math.min(dt, 0.1)) % 1000;
    const over = [...overlays].filter(({ visible }) => visible), { autoReset } = gl.info, { autoClear } = gl;
    gl.info.autoReset = false;
    gl.info.reset();
    for (const thing of over) thing.visible = false;
    gl.setRenderTarget(this.main);
    gl.render(scene, eye);

    const { elements } = eye.projectionMatrix, { develop, shrink, corners, edges } = this.passes, { uniforms } = develop;
    this.lens.set(1 / elements[0], 1 / elements[5]);
    this.nearFar.set(eye.near, eye.far);
    this.turn.setFromMatrix4(eye.matrixWorld);
    // Where the passes find the eye, as cameraPosition.
    camera.position.setFromMatrixPosition(eye.matrixWorld);
    this.run(gl, shrink, this.small);
    if (corners) this.run(gl, corners, this.corners);
    this.airLight(gl);
    this.glow(gl);

    const moved = this.lastEye.distanceTo(eye.position);
    if (moved > 12) this.known = false;
    this.lastEye.copy(eye.position);
    look.set(0, 0, -1).applyMatrix3(this.turn);
    // Against a low sun the eye closes a little, and in fog and at night it opens.
    const against = Math.max(0, look.dot(sunlight.glow)) ** 3 * sunlight.shine * (1 - daylight.cover) * (1 - daylight.night) * pictureNow.open, wanted = 1.04 - 0.24 * against * (0.5 + 0.5 * daylight.dusk) + 0.5 * daylight.night;
    this.exposure = this.known ? MathUtils.damp(this.exposure, wanted, 1.8, dt) : wanted;
    uniforms.uExposure.value = this.exposure;
    uniforms.uGlowShare.value = 0.075 + 0.05 * air[17];
    uniforms.uDrops.value = pictureNow.still ? 0 : pictureNow.rain * pictureNow.open;
    uniforms.uSeconds.value = this.seconds;
    const cool = daylight.dusk * daylight.dawn;
    uniforms.uGrade.value.set(1.04 - 0.16 * cool - 0.07 * daylight.gloom, 0.7 * daylight.dusk * (1 - daylight.dawn) * (1 - daylight.night) - 1.7 * cool - 0.3 * daylight.gloom, 0.16 * (1 - 0.7 * cool) * (1 - 0.5 * air[17]) * (1 - 0.85 * daylight.night));
    // A shutter that is open for a part of each frame.
    uniforms.uBlur.value = this.known && !pictureNow.still && this.fine && dt > 0 ? Math.min(0.42, 0.006 / dt) : 0;
    this.run(gl, develop, this.seen);
    this.run(gl, edges, null);

    this.view.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    this.before.copy(this.view);
    wetUniforms.uSeen.value = this.small.texture;
    (wetUniforms.uSeenView.value as Matrix4).copy(this.view);
    wetUniforms.uSeenEye.value.copy(eye.position);
    wetUniforms.uSeenSteps.value = this.known ? this.steps : 0;
    this.known = true;

    gl.autoClear = false;
    for (const thing of over) {
      thing.visible = true;
      gl.render(thing as never, eye);
    }
    gl.autoClear = autoClear;
    gl.info.autoReset = autoReset;
  }

  /** How far the wet road looks for its mirror picture. */
  steps = 16;

  dispose() {
    for (const each of [this.main, this.small, this.corners, this.beams, this.seen, ...this.down, ...this.up]) each.dispose();
    this.main.depthTexture?.dispose();
    for (const material of Object.values(this.passes)) material?.dispose();
    this.mesh.geometry.dispose();
  }
}
const size = new Vector2(), look = new Vector3();

const STEPS: Record<Quality["reflections"], number> = { static: 0, basic: 10, medium: 16, high: 24 };
let picture: Picture | null = null, owner: WebGLRenderer | null = null;
/** One with all effects and one with fewer. The one that is not in use keeps its shaders and hardly any memory. */
const made = new Map<boolean, Picture>();

/** Makes the picture of a quality ready before it is shown, and asks for its shaders. */
export function preparePicture(gl: WebGLRenderer, quality: Quality) {
  if (!isLight(quality)) return;
  const fine = quality.effects === "high";
  if (!made.has(fine)) made.set(fine, new Picture(fine));
  made.get(fine)!.compile(gl);
}

/** Shows the picture of a quality. Only the game's own canvas calls this; the small ones of the garage draw as they always did. */
export function setPicture(gl: WebGLRenderer, quality: Quality) {
  const before = picture;
  if (isLight(quality)) preparePicture(gl, quality);
  picture = isLight(quality) ? made.get(quality.effects === "high")! : null;
  if (before && before !== picture) before.rest();
  owner = picture && gl;
  pictureUniforms.uAsLight.value = picture ? 1 : 0;
  if (picture) picture.steps = STEPS[quality.reflections];
  forget();
}

/** Call this when the camera jumps: the next frame is then not blurred and the wet road does not mirror the last one. */
export function cutPicture() {
  picture?.cut();
  forget();
}

export function dropPicture() {
  for (const each of made.values()) each.dispose();
  made.clear();
  picture = owner = null;
  pictureUniforms.uAsLight.value = 0;
  forget();
  spare.light?.dispose();
  spare.light = null;
}

/** Whether this renderer keeps its picture as light now. */
export const keepsLight = (gl: WebGLRenderer) => picture !== null && owner === gl;

/** Draws the scene the way its quality wants it. */
export function drawPicture(gl: WebGLRenderer, scene: Scene, eye: Camera, dt: number) {
  if (picture && owner === gl) picture.draw(gl, scene, eye as PerspectiveCamera, dt);
  else gl.render(scene, eye);
}

const spare = { light: null as WebGLRenderTarget | null };
/** Runs something with the target bound that the scene is drawn into, since shaders for the screen differ from those for a texture. `light` asks for another quality than the present one. */
export function forPicture<T>(gl: WebGLRenderer, look: () => T, light = keepsLight(gl)): T {
  const now = gl.getRenderTarget();
  if (now || !light) return look();
  gl.setRenderTarget(spare.light ??= new WebGLRenderTarget(1, 1, { type: HalfFloatType }));
  try { return look(); } finally { gl.setRenderTarget(now); }
}
