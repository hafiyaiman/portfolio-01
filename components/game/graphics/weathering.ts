import type { Material, Texture } from "three";
import { lightByLamps } from "./nightLights.ts";
import { PLAIN } from "./plainShading.ts";

/**
 * Real surfaces for things that only have a colour: grain, stains, rain streaks, cracks and chipped paint, all read from the ground texture.
 * Places are in metres, on the plane that a face is nearest to, so nothing needs texture coordinates.
 */
export const WEATHERING = /* glsl */ `
vec4 wearTexel(vec2 p, vec2 dx, vec2 dy) {
#ifdef ${PLAIN}
  float wide = float(textureSize(groundMap, 0).x);
  return textureLod(groundMap, p, 0.25 * log2(max(1e-6, dot(dx, dx) * wide * wide) * max(1e-6, dot(dy, dy) * wide * wide)));
#else
  return textureGrad(groundMap, p, dx, dy);
#endif
}

/** Rust and rain on galvanized steel. Returns colour and relief in metres. */
vec4 weatheredSteel(vec3 base, vec2 q, vec2 dx, vec2 dy, float upright) {
  vec4 grain = wearTexel(q * 0.9, dx * 0.9, dy * 0.9);
  float patches = 0.8 + 0.4 * smoothstep(0.35, 0.85, grain.b);
  vec3 color = base * patches * (1.0 + 1.3 * (grain.a - 0.5));
#ifndef ${PLAIN}
  vec4 broad = wearTexel(q * 0.17 + 0.41, dx * 0.17, dy * 0.17);
  vec2 down = vec2(0.6, 0.05);
  float run = smoothstep(0.5, 0.85, wearTexel(q * down, dx * down, dy * down).b) * upright;
  color *= 1.0 - 0.3 * run;
  float rust = (1.0 - smoothstep(0.1, 0.42, broad.b)) * smoothstep(0.42, 0.6, grain.a + 0.12 * run);
  color = mix(color, vec3(0.17, 0.068, 0.026) * (0.6 + 0.8 * grain.a), rust * 0.75);
#endif
  return vec4(color, grain.a * 0.0015);
}

/** Concrete and painted concrete: pale and strong colours count as paint, which chips. */
vec4 weatheredPaint(vec3 base, vec2 q, vec2 dx, vec2 dy, float upright) {
  float light = max(base.r, max(base.g, base.b)), tint = (light - min(base.r, min(base.g, base.b))) / max(light, 0.001);
  float dark = 1.0 - smoothstep(0.04, 0.12, light), paint = max(dark, max(smoothstep(0.3, 0.6, tint), smoothstep(0.52, 0.66, light)));
  vec4 grain = wearTexel(q * 0.55, dx * 0.55, dy * 0.55);
  vec3 color = base * (1.0 + (grain.a - 0.5) * mix(1.7, 1.0, paint));
  float chip = 1.0 - smoothstep(0.08, 0.3, grain.b);
#ifndef ${PLAIN}
  vec4 broad = wearTexel(q * 0.13 + 0.37, dx * 0.13, dy * 0.13);
  vec2 down = vec2(0.42, 0.032);
  float run = smoothstep(0.46, 0.86, wearTexel(q * down + 0.19, dx * down, dy * down).b);
  color *= (0.86 + 0.24 * smoothstep(0.2, 0.8, broad.b)) * (1.0 - 0.42 * run * upright * (1.0 - dark));
  // Moss follows the water down bare concrete.
  color = mix(color, vec3(0.085, 0.105, 0.045) * (0.6 + 0.8 * grain.a), upright * (1.0 - paint) * smoothstep(0.55, 1.0, run) * smoothstep(0.5, 0.75, broad.b) * 0.5);
  color *= 1.0 - 0.45 * (1.0 - smoothstep(0.2, 0.36, broad.a)) * (1.0 - 0.6 * paint);
  // Tyres and rain leave dust on dark paint, most of it on top.
  color += vec3(0.05, 0.045, 0.036) * dark * (0.4 + 0.6 * broad.b) * (1.0 - 0.5 * upright);
#endif
  color = mix(color, vec3(0.2, 0.19, 0.17) * (0.5 + grain.a), chip * paint * 0.8);
  color *= 1.0 - 0.28 * chip * (1.0 - paint);
  return vec4(color, grain.a * 0.004 - chip * 0.0025);
}

/** Clean painted sheet and glass, with some rain marks on it and the sky in the glass. */
vec4 weatheredPanel(vec3 base, vec2 q, vec2 dx, vec2 dy, float upright) {
  vec4 grain = wearTexel(q * 0.9, dx * 0.9, dy * 0.9);
  vec3 color = base * (1.0 + 0.5 * (grain.a - 0.5));
#ifndef ${PLAIN}
  vec4 broad = wearTexel(q * 0.21, dx * 0.21, dy * 0.21);
  vec2 down = vec2(0.8, 0.07);
  color *= 1.0 - 0.28 * smoothstep(0.5, 0.86, wearTexel(q * down, dx * down, dy * down).b) * upright;
  color += vec3(0.09, 0.12, 0.14) * smoothstep(0.02, 0.06, base.b - base.r) * smoothstep(0.45, 0.8, broad.b);
#endif
  return vec4(color, 0.0);
}

/** Lays a face on the plane it is nearest to. The second number of a place on a wall is its height. */
void wearPlane(vec3 n, vec3 p, vec3 dx, vec3 dy, out vec2 q, out vec2 qx, out vec2 qy, out float upright) {
  vec3 a = abs(n);
  upright = 1.0 - smoothstep(0.5, 0.72, a.y);
  if (a.y > 0.72) { q = p.xz; qx = dx.xz; qy = dy.xz; }
  else if (a.x > a.z) { q = p.zy; qx = dx.zy; qy = dy.zy; }
  else { q = p.xy; qx = dx.xy; qy = dy.xy; }
}
`;

/** `paint`: concrete and paint. `steel`: galvanized steel. `panel`: clean painted sheet and glass. `sheet`: a painted picture, where pure white stands for parts with only a colour. `facade`: such a picture of buildings, which never move and are lit by the lamps. */
export type Wear = "paint" | "steel" | "panel" | "sheet" | "facade";

const SHEET = /* glsl */ `
  float bare = smoothstep(0.94, 0.985, min(sampledDiffuseColor.r, min(sampledDiffuseColor.g, sampledDiffuseColor.b)));
  if (bare > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, weatheredPaint(diffuseColor.rgb, wearAt, wearDx, wearDy, wearUpright).rgb, bare);`;

const APPLY: Record<Wear, string> = {
  paint: "diffuseColor.rgb = weatheredPaint(diffuseColor.rgb, wearAt, wearDx, wearDy, wearUpright).rgb;",
  steel: "diffuseColor.rgb = weatheredSteel(diffuseColor.rgb, wearAt, wearDx, wearDy, wearUpright).rgb;",
  panel: "diffuseColor.rgb = weatheredPanel(diffuseColor.rgb, wearAt, wearDx, wearDy, wearUpright).rgb;",
  // Glass is the only dark blue grey of these pictures. Each pane sits a little askew, so each shows another piece of the sky.
  facade: /* glsl */ `${SHEET}
#ifndef ${PLAIN}
  else {
    float glass = smoothstep(0.004, 0.02, sampledDiffuseColor.b - sampledDiffuseColor.r) * (1.0 - smoothstep(0.16, 0.3, sampledDiffuseColor.g)) * wearUpright;
    vec4 plaster = wearTexel(wearAt * 0.8, wearDx * 0.8, wearDy * 0.8), stain = wearTexel(wearAt * 0.09, wearDx * 0.09, wearDy * 0.09);
    diffuseColor.rgb *= mix((1.0 + 1.3 * (plaster.a - 0.5)) * (0.84 + 0.26 * stain.b) * (1.0 - 0.3 * (1.0 - smoothstep(0.2, 0.36, stain.a))), 0.75, glass);
    if (glass > 0.0) {
      vec2 pane = floor(wearAt / vec2(1.15, 1.6));
      vec2 askew = fract(sin(vec2(dot(pane, vec2(12.9898, 78.233)), dot(pane, vec2(39.346, 11.135)))) * 43758.5453) - 0.5;
      vec3 look = normalize(vWearPlace - cameraPosition), sky = reflect(look, normalize(normalize(vWearFace) + vec3(askew.x, askew.y, -askew.x) * 0.09));
      float cloud = wearTexel(sky.xz / (abs(sky.y) + 0.35) * 0.16 + askew * 0.1, wearDx * 0.05, wearDy * 0.05).b;
      float mirror = 0.12 + 0.88 * pow(1.0 - abs(dot(look, normalize(vWearFace))), 3.0);
      vec3 seen = mix(vec3(0.05, 0.075, 0.045), mix(vec3(0.3, 0.42, 0.55), vec3(0.72, 0.76, 0.78), smoothstep(0.45, 0.8, cloud)), smoothstep(-0.02, 0.16, sky.y + 0.1 * (cloud - 0.5)));
      // At night the rooms light up instead.
      diffuseColor.rgb += seen * mirror * glass * (1.0 - uNight) * 0.75;
    }
  }
#endif`,
  sheet: /* glsl */ `${SHEET}
#ifndef ${PLAIN}
  else diffuseColor.rgb *= 1.0 + 0.8 * (wearTexel(wearAt * 0.55, wearDx * 0.55, wearDy * 0.55).a - 0.5);
#endif`,
};

/** Adds a real surface to a lit material without one. Places are its own, before it is moved, so the surface stays on things that move. */
export function weather<M extends Material>(material: M, ground: Texture, wear: Wear, base?: { compile: Material["onBeforeCompile"]; key: string }): M {
  material.onBeforeCompile = (shader, renderer) => {
    base?.compile.call(material, shader, renderer);
    shader.uniforms.groundMap = { value: ground };
    const add = (source: string, marker: string, text: string) => {
      if (!source.includes(marker)) throw new Error(`Shader marker ${marker} is missing`);
      return source.replace(marker, () => `${marker}\n${text}`);
    };
    const varyings = "varying vec3 vWearPlace;\nvarying vec3 vWearFace;\n";
    shader.vertexShader = add(add(shader.vertexShader, "#include <common>", varyings), "#include <project_vertex>", "vWearPlace = transformed;\nvWearFace = objectNormal;");
    shader.fragmentShader = add(add(shader.fragmentShader, "#include <common>", `uniform sampler2D groundMap;\n${varyings}${WEATHERING}`), "#include <color_fragment>", `{
  vec2 wearAt, wearDx, wearDy;
  float wearUpright;
  wearPlane(normalize(vWearFace), vWearPlace, dFdx(vWearPlace), dFdy(vWearPlace), wearAt, wearDx, wearDy, wearUpright);
  ${APPLY[wear]}
}`);
  };
  material.customProgramCacheKey = () => `${base?.key ?? ""}-wear-${wear}`;
  return material;
}

/** The same for a material of its own, which street lamps also light. */
export function weatherLit<M extends Material>(material: M, ground: Texture, wear: Wear): M {
  lightByLamps(material);
  return weather(material, ground, wear, { compile: material.onBeforeCompile, key: material.customProgramCacheKey() });
}

/** The inside of the tunnels. `uv` holds metres: along the road, then up a wall or across the road. The light of the lamps is in the colour already, so this only darkens and tints it. */
export const TUNNEL_SURFACE = /* glsl */ `
float tunnelHash(vec2 cell) { return fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453); }
/** How much of a pixel a joint covers: joints every size.x and size.y metres, half as wide as given. */
float tunnelJoint(vec2 m, vec2 size, float half_, vec2 pixel) {
  vec2 off = abs(fract(m / size + 0.5) - 0.5) * size;
  vec2 cover = clamp((half_ + pixel * 0.5 - off) / max(pixel, vec2(1e-4)), 0.0, 1.0) * min(vec2(1.0), 2.0 * half_ / max(pixel, vec2(1e-4)) + step(pixel, vec2(half_)));
  return max(cover.x, cover.y);
}
vec3 tunnelSurface(vec3 base, vec2 m, vec3 n) {
  float light = max(base.r, max(base.g, base.b));
  if (light > 0.93) return base;
  vec2 dx = dFdx(m), dy = dFdy(m), pixel = abs(dx) + abs(dy);
  vec4 grain = wearTexel(m * 0.55, dx * 0.55, dy * 0.55), broad = wearTexel(m * 0.13 + 0.37, dx * 0.13, dy * 0.13);
  float rough = 1.0 + 1.1 * (grain.a - 0.5), crack = 1.0 - smoothstep(0.2, 0.36, broad.a);
  float tint = (light - min(base.r, min(base.g, base.b))) / max(light, 0.001);
  if (abs(n.y) < 0.5 && m.y > 0.16) {
    vec2 down = vec2(0.42, 0.032);
    float run = smoothstep(0.46, 0.86, wearTexel(m * down, dx * down, dy * down).b);
    if (m.y < 2.76) {
      // Glazed tiles, 60 by 30 cm. Spray from the road dirties the lowest rows.
      vec2 at = vec2(m.x, m.y - 0.15), size = vec2(0.6, 0.29), tile = floor(at / size + 0.5);
      at += 0.5 * size;
      tile = floor(at / size);
      float seed = tunnelHash(tile), near = 1.0 - smoothstep(0.1, 0.5, max(pixel.x, pixel.y));
      vec3 color = base * (1.0 + near * (0.16 * (seed - 0.5) - 0.35 * step(0.988, seed))) * (1.0 + 0.35 * (grain.a - 0.5));
      color *= 1.0 - 0.6 * tunnelJoint(at + 0.5 * size, size, 0.008, pixel);
      float spray = (1.0 - smoothstep(0.1, 1.5, m.y + (broad.b - 0.6) * 1.1));
      color = mix(color, color * vec3(0.4, 0.36, 0.3), spray * 0.85);
      return color * (1.0 - 0.3 * run * (0.4 + 0.6 * broad.b));
    }
    // Bare concrete above, in the panels of its formwork, black from exhaust near the roof.
    float joint = tunnelJoint(vec2(m.x, m.y - 4.0), vec2(2.4, 9.0), 0.012, pixel);
    vec2 hole = abs(fract(vec2(m.x / 1.2, (m.y - 3.4) / 1.2)) - 0.5) * 1.2;
    float tie = (1.0 - smoothstep(0.022, 0.03 + pixel.x, length(hole))) * (1.0 - smoothstep(0.03, 0.1, pixel.x));
    vec3 color = base * rough * (0.8 + 0.4 * broad.b) * (1.0 - 0.5 * joint) * (1.0 - 0.5 * tie) * (1.0 - 0.24 * run * (0.3 + 0.7 * broad.b)) * (1.0 - 0.4 * crack);
    return color * mix(vec3(1.0), vec3(0.62, 0.59, 0.55), smoothstep(3.6, 5.2, m.y + (broad.b - 0.6)));
  }
  if (n.y < -0.5) {
    float joint = tunnelJoint(vec2(m.x, m.y + 4.0), vec2(4.0, 8.0), 0.02, pixel);
    // Water comes through the joints and leaves lime.
    float leak = (1.0 - smoothstep(0.05, 0.7, abs(fract(m.x / 4.0 + 0.5) - 0.5) * 4.0 + (grain.b - 0.4) * 0.5)) * smoothstep(0.62, 0.8, broad.b);
    float soot = exp(-pow(abs(m.y) - 1.9, 2.0) * 0.7);
    vec3 color = base * rough * (0.78 + 0.44 * broad.b) * (1.0 - 0.6 * joint) * (1.0 - 0.45 * crack);
    return color * (1.0 - 0.35 * soot) * mix(vec3(1.0), vec3(1.5, 1.45, 1.32), leak * 0.6);
  }
  float chip = 1.0 - smoothstep(0.08, 0.3, grain.b);
  // Black and yellow kerbs, the walkway behind them and the white lines.
  if (abs(n.y) < 0.5 || abs(m.y) > 4.76 || tint > 0.4) return base * rough * (0.75 + 0.45 * broad.b) * (1.0 - 0.5 * chip) + light * vec3(0.05, 0.045, 0.036) * (1.0 - tint);
  float wheel = abs(abs(abs(m.y) - 1.75) - 0.78), worn = (1.0 - smoothstep(0.1, 0.55, wheel)) * (0.55 + 0.6 * broad.a);
  float oil = (1.0 - smoothstep(0.1, 0.7, abs(abs(m.y) - 1.75))) * smoothstep(0.55, 0.85, broad.b);
  return base * (1.0 + 2.2 * (grain.a - 0.5)) * (0.8 + 0.4 * broad.b) * (1.0 - 0.3 * worn) * (1.0 - 0.25 * oil) * (1.0 - 0.45 * crack) * mix(vec3(1.0), vec3(0.8, 0.74, 0.64), smoothstep(3.6, 4.7, abs(m.y)) * 0.8);
}
`;
