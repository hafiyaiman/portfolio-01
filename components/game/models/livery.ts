import { CanvasTexture, DataTexture, SRGBColorSpace, TextureLoader, type Material, type Texture } from "three";
import { cleanPlate, type Build, type Livery } from "../garage/catalog.ts";

/** Pictures that lie over the paint. Where they are clear, the chosen colour shows. */
const FILES: Record<Livery, string | null> = { normal: null, polis: "/models/civic-polis.webp?v=1", spoon: "/models/civic-spoon.webp?v=4" };
/** Where things lie on the sheet of the Civic, from scripts/build-civic.mjs: the body above, small pictures and the number plate below. */
const BODY = "0.8", PLATE = { left: "0.5", top: "0.8", width: "0.5", height: "0.0859375" };

/** Letters on the windows, from scripts/cars/civicLetters.mjs: only the letters are drawn. */
const LETTERS = "vec4(0.4929, 0.0, 0.7214, 0.0914)";

const flat = (...color: number[]) => {
  const picture = new DataTexture(new Uint8Array(color), 1, 1);
  picture.needsUpdate = true;
  return picture;
};
const CLEAR = flat(0, 0, 0, 0), BLANK = flat(8, 8, 8, 255);
const loaded = new Map<string, Texture>();

/** Until it has loaded, or if it cannot, the car is in its plain colour. */
function pictureOf(livery: Livery): Texture {
  const file = FILES[livery];
  if (!file || typeof document === "undefined") return CLEAR;
  let picture = loaded.get(file);
  if (!picture) {
    picture = new TextureLoader().load(file, undefined, undefined, () => loaded.delete(file));
    picture.colorSpace = SRGBColorSpace;
    picture.flipY = false;
    // Else the clear parts would darken the edges.
    picture.premultiplyAlpha = true;
    picture.anisotropy = 8;
    loaded.set(file, picture);
  }
  return picture;
}

/** White letters on black, as on Malaysian cars. */
function plateOf(text: string): Texture {
  const canvas = typeof document === "undefined" ? null : document.createElement("canvas"), pen = canvas?.getContext("2d");
  if (!canvas || !pen || !text) return BLANK;
  canvas.width = 512;
  canvas.height = 112;
  pen.fillStyle = "#070707";
  pen.fillRect(0, 0, 512, 112);
  pen.strokeStyle = "#2c2c2c";
  pen.lineWidth = 3;
  pen.strokeRect(5, 5, 502, 102);
  pen.fillStyle = "#f2f2ee";
  pen.font = "700 84px Arial, Helvetica, sans-serif";
  pen.textAlign = "center";
  pen.textBaseline = "alphabetic";
  pen.fillText(text, 256, 86, 470);
  const picture = new CanvasTexture(canvas);
  picture.colorSpace = SRGBColorSpace;
  picture.flipY = false;
  picture.anisotropy = 8;
  return picture;
}

export type Dress = { wear(build: Build): void; dispose(): void };

/** Lets paint made for the Civic's sheet wear a livery and a number plate. Call it after wetCar. */
export function dress(materials: Material[]): Dress {
  const worn = { uLivery: { value: CLEAR as Texture }, uPlate: { value: BLANK as Texture } };
  let text = "";
  const drop = () => { if (worn.uPlate.value !== BLANK) worn.uPlate.value.dispose(); };
  for (const material of materials) {
    const { onBeforeCompile } = material, key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(material, shader, renderer);
      Object.assign(shader.uniforms, worn);
      const add = (marker: string, change: (marker: string) => string) => {
        if (!shader.fragmentShader.includes(marker)) throw new Error(`Shader marker ${marker} is missing`);
        shader.fragmentShader = shader.fragmentShader.replace(marker, () => change(marker));
      };
      add("#include <common>", marker => `${marker}\nuniform sampler2D uLivery, uPlate;`);
      add("#include <map_fragment>", () => /* glsl */ `
vec3 sheet = texture2D(map, vMapUv).rgb;
vec4 livery = texture2D(uLivery, vec2(vMapUv.x, vMapUv.y / ${BODY}));
vec4 letters = ${LETTERS};
if (livery.a < 0.3 && all(greaterThan(vMapUv, letters.xy)) && all(lessThan(vMapUv, letters.zw))) discard;
vec2 onPlate = (vMapUv - vec2(${PLATE.left}, ${PLATE.top})) / vec2(${PLATE.width}, ${PLATE.height});
vec3 plate = texture2D(uPlate, onPlate).rgb;
diffuseColor.rgb = vMapUv.y < ${BODY} ? diffuseColor.rgb * sheet * (1.0 - livery.a) + livery.rgb : onPlate.x > 0.0 && onPlate.y < 1.0 ? plate : sheet;`);
    };
    material.customProgramCacheKey = () => `${key}-dressed`;
  }
  return {
    wear({ livery, plate }) {
      worn.uLivery.value = pictureOf(livery);
      const next = cleanPlate(plate);
      if (next === text) return;
      drop();
      worn.uPlate.value = plateOf(text = next);
    },
    dispose: drop,
  };
}
