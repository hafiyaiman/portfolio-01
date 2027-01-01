import { FILM } from "./film.ts";
import { AIR } from "./airFog.ts";
import { LIT } from "./nightLights.ts";

/** One triangle over the whole picture. */
export const WHOLE = /* glsl */ `
varying vec2 vAt;
void main() { vAt = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const NOISE = /* glsl */ `
/** Evenly spread numbers for neighbouring pixels (Jimenez). */
float spread(vec2 pixel) { return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))); }
`;

/** Half the size: the light of four pixels, and in alpha the metres to the nearest of them. The wet road mirrors this in the next frame. */
export const SHRINK = /* glsl */ `
uniform sampler2D uPicture, uDepth;
uniform vec2 uTexel, uNearFar;
varying vec2 vAt;
float metres(vec2 at) { return uNearFar.x * uNearFar.y / (uNearFar.y - texture2D(uDepth, at).r * (uNearFar.y - uNearFar.x)); }
void main() {
  vec3 light = texture2D(uPicture, vAt).rgb;
  vec2 o = uTexel * 0.5;
  float near = min(min(metres(vAt + o), metres(vAt - o)), min(metres(vAt + vec2(o.x, -o.y)), metres(vAt - vec2(o.x, -o.y))));
  // A pixel that is not a number would spread over the whole picture.
  gl_FragColor = vec4(clamp(light, 0.0, 60.0), near);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, uNearFar.y);
}
`;

const FROM_DEPTH = /* glsl */ `
uniform vec2 uLens;
/** A place as the eye sees it, ahead is +z. */
vec3 placeAt(vec2 at, float far) { return vec3((at * 2.0 - 1.0) * uLens * far, far); }
`;

/** How much of the sky every place misses, from what stands within about a metre of it. It also puts the contact shadows under cars, walls and plants. */
export const CORNERS = /* glsl */ `
uniform sampler2D uSmall;
uniform vec2 uTexel;
varying vec2 vAt;
${FROM_DEPTH}${NOISE}
void main() {
  float far = texture2D(uSmall, vAt).a;
  if (far > 90.0) { gl_FragColor = vec4(1.0); return; }
  vec3 place = placeAt(vAt, far);
  float right = texture2D(uSmall, vAt + vec2(uTexel.x, 0.0)).a, left = texture2D(uSmall, vAt - vec2(uTexel.x, 0.0)).a;
  float above = texture2D(uSmall, vAt + vec2(0.0, uTexel.y)).a, below = texture2D(uSmall, vAt - vec2(0.0, uTexel.y)).a;
  // The side that belongs to the same surface.
  vec3 across = abs(right - far) < abs(left - far) ? placeAt(vAt + vec2(uTexel.x, 0.0), right) - place : place - placeAt(vAt - vec2(uTexel.x, 0.0), left);
  vec3 along = abs(above - far) < abs(below - far) ? placeAt(vAt + vec2(0.0, uTexel.y), above) - place : place - placeAt(vAt - vec2(0.0, uTexel.y), below);
  vec3 face = normalize(cross(along, across));
  float reach = clamp(0.55 / (uLens.y * far), 3.0 * uTexel.y, 0.16), turn = spread(gl_FragCoord.xy) * 6.2832, hidden = 0.0;
  for (int i = 0; i < 10; i++) {
    float r = (float(i) + 0.5) / 10.0, a = turn + float(i) * 2.39996;
    vec2 at = vAt + vec2(cos(a) * uTexel.x / uTexel.y, sin(a)) * reach * r;
    vec3 way = placeAt(at, texture2D(uSmall, at).a) - place;
    float squared = dot(way, way);
    hidden += max(0.0, dot(way, face) - 0.012 * far * 0.3 - 0.015) / (squared + 0.06) * smoothstep(1.7, 0.5, squared) * 0.42;
  }
  gl_FragColor = vec4(vec3(mix(clamp(1.0 - hidden * 0.5, 0.0, 1.0), 1.0, smoothstep(45.0, 90.0, far))), 1.0);
}
`;

/** Light that hangs in the air: rays of the sun between trees, the beams of the headlights, the cones of street lamps, the red of rear lights, and mist that drifts low over the road. */
export const beamShader = (steps: number, sunny: boolean) => /* glsl */ `
#define STEPS ${steps}
${sunny ? "#define SUN_SHADOW" : ""}
precision highp sampler2DShadow;
uniform sampler2D uSmall, uNoise;
uniform vec4 uAir[5];
uniform mat3 uTurn;
uniform vec3 uSunWay, uSunLight, uLampLight;
uniform vec4 uLamps[${LIT}], uTails[2];
uniform vec4 uBeamAt[2];
uniform vec3 uBeamWay[2], uBeamUp;
uniform float uReach, uTurnNoise;
#ifdef SUN_SHADOW
uniform sampler2DShadow uSunMap;
uniform mat4 uSunView;
#endif
varying vec2 vAt;
${FROM_DEPTH}${NOISE}${AIR}
void main() {
  float far = texture2D(uSmall, vAt).a;
  vec3 ahead = placeAt(vAt, 1.0);
  float slant = length(ahead);
  vec3 way = uTurn * vec3(ahead.xy, -1.0) / slant;
  float most = min(far * slant, uReach), start = 0.6;
  vec3 light = vec3(0.0);
  float clear = 1.0, haze = uAir[4].y, toSun = max(dot(way, uSunWay), 0.0);
  // Drops and haze send most light on in its own direction.
  float phase = 0.012 + 0.16 * pow(toSun, 5.0) + 0.8 * pow(toSun, 32.0);
  float shift = spread(gl_FragCoord.xy + uTurnNoise), before = start;
  for (int i = 0; i < STEPS; i++) {
    // Short steps near the eye, where the beams are.
    float share = (float(i) + shift + 0.5) / float(STEPS), t = start + (most - start) * share * share, step_ = min(t - before, most);
    before = t;
    if (t > most) break;
    vec3 p = cameraPosition + way * t;
    float low = exp(-max(p.y - uAir[3].x, 0.0) * uAir[3].y);
    vec2 drift = vec2(uAir[4].z * 0.9, uAir[4].z * 0.5);
    float wisp = textureLod(uNoise, (p.xz + drift) / 90.0 + p.y * 0.012, 0.0).r * 0.65 + textureLod(uNoise, (p.xz * 1.7 - drift * 1.6) / 60.0 + p.y * 0.03, 0.0).g * 0.35;
    float thick = haze * (0.35 + 0.65 * low) * (0.25 + 1.5 * smoothstep(0.3, 0.75, wisp));
    vec3 here = vec3(0.0);
#ifdef SUN_SHADOW
    vec4 onMap = uSunView * vec4(p, 1.0);
    vec3 at = onMap.xyz / onMap.w;
    float sun = all(greaterThan(at, vec3(0.0))) && all(lessThan(at, vec3(1.0))) ? texture(uSunMap, vec3(at.xy, at.z - 0.002)) : 0.6;
    here += uSunLight * sun * phase * (0.0035 + 0.05 * thick);
#endif
    for (int k = 0; k < 2; k++) {
      if (uBeamAt[k].w <= 0.0) continue;
      vec3 from = p - uBeamAt[k].xyz;
      float along = dot(from, uBeamWay[k]);
      if (along < 0.05) continue;
      vec3 off = from / along - uBeamWay[k];
      float rise = dot(off, uBeamUp), aside = length(off - uBeamUp * rise);
      bool full = uAir[4].x > 1.5;
      float shape = exp(-aside * aside * 7.0) * (full ? exp(-rise * rise * 60.0) : smoothstep(0.05, -0.02, rise) * exp(min(rise, 0.0) * 9.0));
      here += uBeamAt[k].w * shape / (along * along * 0.06 + along * 0.5 + 0.7) * vec3(1.0, 0.95, 0.86) * (0.01 + 0.55 * thick) * exp(-along * 0.028);
    }
    for (int k = 0; k < ${LIT}; k++) {
      if (uLamps[k].w <= 0.0) continue;
      vec3 to = uLamps[k].xyz - p;
      float squared = dot(to, to), down = to.y / sqrt(squared + 0.01);
      // Bright close to the lamp and soon gone, or its glow lay over the whole road like a brown veil.
      here += uLamps[k].w * uLampLight * smoothstep(0.3, 0.92, down) / (squared * (1.0 + 0.028 * squared) + 3.0) * (0.008 + 0.3 * thick);
    }
    for (int k = 0; k < 2; k++) {
      vec3 to = uTails[k].xyz - p;
      here += uTails[k].w * vec3(1.0, 0.035, 0.015) / (dot(to, to) * 2.2 + 0.4) * (0.006 + 0.35 * thick);
    }
    light += here * clear * step_;
    // Drifting patches also hide what lies behind them.
    float patch_ = uAir[1].w * 5.0 * low * smoothstep(0.5, 0.8, wisp);
    float hides = 1.0 - exp(-patch_ * step_ * smoothstep(8.0, 30.0, t));
    light += clear * hides * airColor(way);
    clear *= 1.0 - hides;
  }
  gl_FragColor = vec4(light, clear);
}
`;

/** Every second step of the glow is half the size, with a soft filter so that small bright lamps do not flicker. */
export const GLOW_DOWN = /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uFirst;
varying vec2 vAt;
vec3 take(vec2 o) { return texture2D(uFrom, vAt + o * uTexel).rgb; }
vec3 calm(vec3 c) { return uFirst > 0.5 ? c / (1.0 + 0.4 * max(c.r, max(c.g, c.b))) : c; }
void main() {
  vec3 mid = calm(take(vec2(0.0))) * 4.0 + calm(take(vec2(-1.0, -1.0))) + calm(take(vec2(1.0, -1.0))) + calm(take(vec2(-1.0, 1.0))) + calm(take(vec2(1.0, 1.0)));
  vec3 sum = mid * 0.125;
  if (uFirst > 0.5) {
    // Only what is brighter than white paper in the sun, without an edge.
    float high = max(sum.r, max(sum.g, sum.b));
    sum *= smoothstep(0.7, 3.0, high);
  }
  gl_FragColor = vec4(sum, 1.0);
}
`;
export const GLOW_UP = /* glsl */ `
uniform sampler2D uFrom, uBase;
uniform vec2 uTexel;
varying vec2 vAt;
vec3 take(vec2 o) { return texture2D(uFrom, vAt + o * uTexel).rgb; }
void main() {
  vec3 wide = take(vec2(0.0)) * 4.0 + (take(vec2(1.0, 0.0)) + take(vec2(-1.0, 0.0)) + take(vec2(0.0, 1.0)) + take(vec2(0.0, -1.0))) * 2.0
    + take(vec2(1.0, 1.0)) + take(vec2(-1.0, 1.0)) + take(vec2(1.0, -1.0)) + take(vec2(-1.0, -1.0));
  gl_FragColor = vec4(texture2D(uBase, vAt).rgb + wide / 16.0 * 0.85, 1.0);
}
`;

/** Puts everything together and develops the film. */
export const developShader = (fine: boolean) => /* glsl */ `
${fine ? "#define FINE" : ""}
uniform sampler2D uPicture, uDepth, uSmall, uBeams, uGlow, uCorners;
uniform vec2 uNearFar;
uniform vec2 uTexel, uHalf;
uniform float uExposure, uGlowShare, uDrops, uSeconds;
uniform vec3 uGrade;
uniform mat4 uBefore, uCarInside;
uniform mat3 uTurn;
uniform vec3 uCarSize;
uniform float uBlur;
varying vec2 vAt;
${FROM_DEPTH}${NOISE}${FILM}
#ifdef FINE
float dropHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/** A few drops on the lens, that sit, shrink and sometimes run. Returns how they bend the picture, and in z how much of a drop is here. */
vec3 lensDrops(vec2 at) {
  vec3 sum = vec3(0.0);
  float wide = uTexel.y / uTexel.x;
  for (int i = 0; i < 2; i++) {
    float size = i == 0 ? 5.0 : 9.0;
    vec2 p = vec2(at.x * wide, at.y) * size + float(i) * 13.7, cell = floor(p);
    float turn = uSeconds * (0.09 + 0.07 * dropHash(cell + 3.1)) + dropHash(cell), age = fract(turn), id = dropHash(cell + floor(turn) * 7.7);
    if (id > 0.13 * uDrops) continue;
    vec2 centre = cell + 0.3 + 0.4 * vec2(dropHash(cell + id), dropHash(cell - id));
    centre.y -= smoothstep(0.45, 1.0, age) * 0.22;
    vec2 off = p - centre;
    float r = 0.035 + 0.06 * dropHash(cell + 9.2 + id), d = length(off * vec2(1.0, 0.82)) / r, inside = smoothstep(1.0, 0.45, d) * smoothstep(0.0, 0.03, age) * smoothstep(1.0, 0.7, age);
    sum += vec3(-off / size * 0.8, 1.0) * inside;
  }
  return sum;
}
#endif
void main() {
  vec2 at = vAt;
#ifdef FINE
  float drop = 0.0;
  if (uDrops > 0.0) { vec3 bend = lensDrops(vAt); at = clamp(vAt + bend.xy, 0.001, 0.999); drop = min(bend.z, 1.0); }
#endif
  vec3 light = texture2D(uPicture, at).rgb;
  // In full size: the small one is wider round thin things, and lamp posts would get steps.
  float far = uNearFar.x * uNearFar.y / (uNearFar.y - texture2D(uDepth, at).r * (uNearFar.y - uNearFar.x));
#ifdef FINE
  if (uBlur > 0.0) {
    vec3 eye = placeAt(at, far), place = cameraPosition + uTurn * vec3(eye.xy, -eye.z);
    vec3 car = abs((uCarInside * vec4(place, 1.0)).xyz) - uCarSize;
    // The camera follows the car, so the car stays sharp.
    if (max(car.x, max(car.y, car.z)) > 0.0) {
      vec4 then = uBefore * vec4(place, 1.0);
      vec2 moved = (at - (then.xy / then.w * 0.5 + 0.5)) * uBlur;
      float pixels = length(moved / uTexel);
      if (then.w > 0.0 && pixels > 1.0) {
        moved *= min(1.0, 18.0 / pixels);
        float shift = spread(gl_FragCoord.xy) - 0.5, weight = 1.0;
        for (int i = 0; i < 5; i++) {
          vec2 there = at + moved * ((float(i) + shift + 0.5) / 5.0 - 0.5);
          // Not from something much nearer, or the car would smear over the road.
          float ok = step(far * 0.6, textureLod(uSmall, there, 0.0).a);
          light += textureLod(uPicture, there, 0.0).rgb * ok;
          weight += ok;
        }
        light /= weight;
      }
    }
  }
  // Four neighbours, less from other distances, undo the grain of the corners.
  vec2 o = uHalf;
  float open = 0.0, sum = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 there = at + vec2(x, y) * o * 1.3;
    float same = exp(-abs(textureLod(uSmall, there, 0.0).a - far) / (0.04 * far + 0.05)) + 0.001;
    open += textureLod(uCorners, there, 0.0).r * same;
    sum += same;
  }
  light *= mix(vec3(open / sum), vec3(1.0), 0.18 * (1.0 - open / sum));
#endif
  // The beams are half the size too: take them from the same distance, or they shine through the car's edge. Nine of them hold every
  // step of the grain once, so none of it is left.
  vec4 beams = vec4(0.0);
  float all_ = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 there = at + vec2(i % 3 - 1, i / 3 - 1) * uHalf;
    float same = 1.0 / (0.02 + abs(textureLod(uSmall, there, 0.0).a - far) / far);
    beams += textureLod(uBeams, there, 0.0) * same;
    all_ += same;
  }
  beams /= all_;
  light = light * beams.a + beams.rgb;
  vec3 glow = texture2D(uGlow, at).rgb;
  light += glow * uGlowShare;
#ifdef FINE
  light = mix(light, light * 1.03 + glow * 0.05, drop * 0.7);
#endif
  light *= uExposure * (1.0 - 0.16 * dot(vAt - 0.5, vAt - 0.5));
  vec3 seen = film(max(light, 0.0));
  float grey = dot(seen, vec3(0.2126, 0.7152, 0.0722));
  // Saturation, warmth, and a little more contrast around the middle.
  seen = max(mix(vec3(grey), seen, uGrade.x) * (1.0 + vec3(0.03, 0.0, -0.03) * uGrade.y), 0.0);
  seen = mix(1.055 * pow(seen, vec3(1.0 / 2.4)) - 0.055, seen * 12.92, vec3(lessThanEqual(seen, vec3(0.0031308))));
  seen = mix(seen, seen * seen * (3.0 - 2.0 * seen), uGrade.z);
  // Breaks the bands in fog and dark sky.
  seen += (spread(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(seen, dot(seen, vec3(0.299, 0.587, 0.114)));
}
`;

/** Smooths the last edges after the film curve (after FXAA 3 by Timothy Lottes, with a short search along the edge). */
export const EDGES = /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uTexel;
varying vec2 vAt;
float luma(vec2 o) { return textureLod(uFrom, vAt + o * uTexel, 0.0).a; }
void main() {
  vec4 middle = textureLod(uFrom, vAt, 0.0);
  float m = middle.a, n = luma(vec2(0.0, 1.0)), s = luma(vec2(0.0, -1.0)), e = luma(vec2(1.0, 0.0)), w = luma(vec2(-1.0, 0.0));
  float high = max(m, max(max(n, s), max(e, w))), low = min(m, min(min(n, s), min(e, w))), range = high - low;
  if (range < max(0.045, high * 0.125)) { gl_FragColor = vec4(middle.rgb, 1.0); return; }
  float ne = luma(vec2(1.0, 1.0)), nw = luma(vec2(-1.0, 1.0)), se = luma(vec2(1.0, -1.0)), sw = luma(vec2(-1.0, -1.0));
  float level = abs(nw + sw - 2.0 * w) + 2.0 * abs(n + s - 2.0 * m) + abs(ne + se - 2.0 * e), upright = abs(nw + ne - 2.0 * n) + 2.0 * abs(w + e - 2.0 * m) + abs(sw + se - 2.0 * s);
  bool flat_ = level >= upright;
  float one = flat_ ? s : w, two = flat_ ? n : e, stepOne = abs(one - m), stepTwo = abs(two - m);
  vec2 side = flat_ ? vec2(0.0, 1.0) : vec2(1.0, 0.0), run = flat_ ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  float edge, steep = 0.25 * max(stepOne, stepTwo);
  if (stepOne >= stepTwo) { side = -side; edge = 0.5 * (one + m); } else edge = 0.5 * (two + m);
  float back = 0.0, on = 0.0, endBack = 0.0, endOn = 0.0;
  bool doneBack = false, doneOn = false;
  for (int i = 0; i < 7; i++) {
    float far = i < 3 ? 1.0 : 2.0;
    if (!doneBack) { back += far; endBack = luma(side * 0.5 - run * back) - edge; doneBack = abs(endBack) >= steep; }
    if (!doneOn) { on += far; endOn = luma(side * 0.5 + run * on) - edge; doneOn = abs(endOn) >= steep; }
    if (doneBack && doneOn) break;
  }
  bool nearBack = back < on;
  bool right = ((nearBack ? endBack : endOn) < 0.0) != (m - edge < 0.0);
  float shift = right ? 0.5 - min(back, on) / (back + on) : 0.0;
  float mean = (2.0 * (n + s + e + w) + ne + nw + se + sw) / 12.0, sub = smoothstep(0.0, 1.0, clamp(abs(mean - m) / range, 0.0, 1.0));
  gl_FragColor = vec4(textureLod(uFrom, vAt + side * max(shift, sub * sub * 0.6) * uTexel, 0.0).rgb, 1.0);
}
`;
