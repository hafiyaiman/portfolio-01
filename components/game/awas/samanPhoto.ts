import { HalfFloatType, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, ShaderMaterial, UnsignedByteType, Vector3, WebGLRenderTarget, type Scene, type WebGLRenderer } from "three";
import { FILM } from "../graphics/film.ts";
import { keepsLight, overlays } from "../graphics/picture.ts";
import { streetLamps } from "../hunt/darkLamps.ts";
import { OCCLUDED_LAYER } from "../world/terrainOcclusion.ts";

/** Pixels of the picture. */
export const PHOTO = { width: 960, height: 720 };
/** Half the height of what it shows around the car, in metres. */
const AROUND = 1.75;

const eye = new PerspectiveCamera(10, PHOTO.width / PHOTO.height, 0.5, 400), whole = new OrthographicCamera(-1, 1, 1, -1, 0, 1), aim = new Vector3();
eye.layers.enable(OCCLUDED_LAYER);

/** How a picture is cut to fit on a canvas of so many pixels. Never more than three pieces each way: a very small canvas gives a smaller picture. */
export function piecesFor(canvasWidth: number, canvasHeight: number) {
  const across = Math.min(3, Math.ceil(PHOTO.width / canvasWidth)), down = Math.min(3, Math.ceil(PHOTO.height / canvasHeight));
  const scale = Math.min(1, canvasWidth * across / PHOTO.width, canvasHeight * down / PHOTO.height);
  return { across, down, wide: Math.floor(PHOTO.width * scale / across), high: Math.floor(PHOTO.height * scale / down) };
}

type Pixels = { data: Uint8Array; width: number; height: number };

/** The film curve of the game and the colours of a screen. */
const develop = () => new ShaderMaterial({
  depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uPicture: { value: null } },
  vertexShader: "varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: /* glsl */ `
uniform sampler2D uPicture;
varying vec2 vAt;
${FILM}
void main() {
  vec3 view = film(texture2D(uPicture, vAt).rgb * 1.04);
  gl_FragColor = vec4(mix(1.055 * pow(view, vec3(1.0 / 2.4)) - 0.055, view * 12.92, vec3(lessThanEqual(view, vec3(0.0031308)))), 1.0);
}`,
});

/**
 * Takes one picture of the car from the pole, between two frames. Like the mirror of a hunt it is drawn the way the present quality draws:
 * as light into a texture, or on the canvas itself before the real picture covers it, since the shaders of the two differ.
 */
export function takePhoto(gl: WebGLRenderer, scene: Scene, from: Vector3, car: { x: number; y: number; z: number }, page: { width: number; height: number }): Promise<Pixels> {
  eye.position.copy(from);
  aim.set(car.x, car.y + 0.1, car.z);
  eye.fov = 2 * Math.atan(AROUND / from.distanceTo(aim)) * 180 / Math.PI;
  eye.lookAt(aim);
  eye.updateProjectionMatrix();
  eye.updateMatrixWorld();

  const tallness = streetLamps.current?.material.uniforms.uTall, before = tallness?.value, shadows = gl.shadowMap.autoUpdate, over = [...overlays].filter(({ visible }) => visible);
  for (const thing of over) thing.visible = false;
  gl.shadowMap.autoUpdate = false;
  const clean = () => {
    gl.shadowMap.autoUpdate = shadows;
    if (tallness) tallness.value = before;
    for (const thing of over) thing.visible = true;
  };
  if (!keepsLight(gl)) {
    // The canvas of a phone has fewer pixels than the picture, so that is put together from pieces.
    const ratio = gl.getPixelRatio(), { wide, high, across, down } = piecesFor(gl.domElement.width, gl.domElement.height), width = wide * across, height = high * down;
    const data = new Uint8Array(width * height * 4), piece = new Uint8Array(wide * high * 4), context = gl.getContext();
    if (tallness) tallness.value = height / 2;
    try {
      gl.setViewport(0, 0, wide / ratio, high / ratio);
      gl.setScissor(0, 0, wide / ratio, high / ratio);
      gl.setScissorTest(true);
      for (let row = 0; row < down; row++) for (let column = 0; column < across; column++) {
        eye.setViewOffset(width, height, column * wide, row * high, wide, high);
        gl.render(scene, eye);
        context.readPixels(0, 0, wide, high, context.RGBA, context.UNSIGNED_BYTE, piece);
        // Rows of pixels begin at the bottom, and pieces at the top.
        for (let y = 0; y < high; y++) data.set(piece.subarray(y * wide * 4, (y + 1) * wide * 4), (((down - 1 - row) * high + y) * width + column * wide) * 4);
      }
    } finally {
      eye.clearViewOffset();
      gl.setScissorTest(false);
      gl.setViewport(0, 0, page.width, page.height);
      gl.setScissor(0, 0, page.width, page.height);
      clean();
    }
    return Promise.resolve({ data, width, height });
  }

  const { width, height } = PHOTO, target = gl.getRenderTarget(), light = new WebGLRenderTarget(width, height, { type: HalfFloatType, samples: 4 }), print = new WebGLRenderTarget(width, height, { type: UnsignedByteType, depthBuffer: false });
  const sheet = new Mesh(new PlaneGeometry(2, 2), develop()), data = new Uint8Array(width * height * 4);
  const done = () => { light.dispose(); print.dispose(); sheet.geometry.dispose(); sheet.material.dispose(); };
  if (tallness) tallness.value = height / 2;
  try {
    gl.setRenderTarget(light);
    gl.render(scene, eye);
    sheet.frustumCulled = false;
    sheet.material.uniforms.uPicture.value = light.texture;
    gl.setRenderTarget(print);
    gl.render(sheet, whole);
  } catch (error) {
    done();
    throw error;
  } finally {
    gl.setRenderTarget(target);
    clean();
  }
  return gl.readRenderTargetPixelsAsync(print, 0, 0, width, height, data).then(() => ({ data, width, height })).finally(done);
}
