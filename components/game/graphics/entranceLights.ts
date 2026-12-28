import { GUARDHOUSE, GUARDHOUSE_FRAME, NAME_WALL } from "../environment/entrance.ts";

const number = (value: number) => value.toFixed(3);
const vec = (...values: number[]) => `vec${values.length}(${values.map(number).join(", ")})`;
const { origin, x: across, z: along } = GUARDHOUSE_FRAME, { half: [HX, HZ], floor: FLOOR, sill: SILL, head: HEAD } = GUARDHOUSE, CEILING = HEAD + 0.14;
/** Floodlights in the hedge at the foot of the name: how many, how high above its foot and how far before its face. */
const FLOODS = 6, FLOOD_UP = 0.55, FLOOD_OUT = 1.25;

/** The entrance at Genting Sempah at night, for the material it is painted with: light in the guardhouse, and floodlights on the name.
 * Behind each pane lies a room with a lamp on its ceiling and the windows of the other side. Frames stay dark, and the curtains let some light through. */
export const ENTRANCE_LIGHTS = /* glsl */ `
if (uNight > 0.0) {
  vec3 entrancePlace = cameraPosition - vViewPosition * mat3(viewMatrix), entranceFace = inverseTransformDirection(normal, viewMatrix);
  vec3 off = entrancePlace - ${vec(origin.x, origin.y, origin.z)};
  mat3 turn = mat3(${vec(across.x, 0, along.x)}, ${vec(0, 1, 0)}, ${vec(across.z, 0, along.z)});
  vec3 house = turn * off;
  if (dot(house.xz, house.xz) < 30.0 && house.y < 3.2) {
    vec2 beyond = max(abs(house.xz) - ${vec(HX, HZ)}, 0.0);
    if (max(beyond.x, beyond.y) < 0.004 && house.y > ${number(SILL)} && house.y < ${number(HEAD)}) {
      float glass = 1.0 - smoothstep(0.22, 0.42, sampledDiffuseColor.g), curtain = smoothstep(1.22, 1.5, sampledDiffuseColor.b / max(sampledDiffuseColor.g, 0.001));
      vec3 ray = turn * normalize(entrancePlace - cameraPosition);
      ray += (1.0 - step(0.0001, abs(ray))) * 0.0001;
      vec3 wall = vec3(${number(HX - 0.08)}, 0.0, ${number(HZ - 0.08)}), inside = clamp(house, vec3(-wall.x, 0.0, -wall.z), vec3(wall.x, 9.0, wall.z));
      vec3 most = vec3(sign(ray.x) * wall.x, ray.y > 0.0 ? ${number(CEILING)} : ${number(FLOOR)}, sign(ray.z) * wall.z), far = (most - inside) / ray;
      float reach = min(far.x, min(far.y, far.z));
      vec3 hit = inside + ray * reach;
      vec3 room;
      if (reach == far.y) room = ray.y > 0.0 ? mix(vec3(0.62), vec3(3.4), (1.0 - smoothstep(0.1, 0.16, abs(hit.x))) * (1.0 - smoothstep(0.6, 0.68, abs(hit.z)))) : vec3(0.1, 0.085, 0.07);
      else {
        float side = reach == far.x ? hit.z : hit.x, pane = smoothstep(0.02, 0.05, abs(fract(side / 0.55 + 0.5) - 0.5) * 0.55);
        room = mix(vec3(0.3, 0.26, 0.2), vec3(0.62, 0.58, 0.5), smoothstep(${number(FLOOR)}, ${number(HEAD)}, hit.y));
        if (hit.y > ${number(SILL)} && hit.y < ${number(HEAD - 0.06)}) room = mix(room, vec3(0.05, 0.055, 0.06), pane);
      }
      room = mix(room, vec3(0.62, 0.45, 0.42) * (0.2 + 4.5 * sampledDiffuseColor.b), curtain);
      totalEmissiveRadiance += uNight * glass * 1.5 * room * vec3(1.0, 0.8, 0.52);
    } else {
      // What falls out of the windows, on the kerb, the grass and the bushes.
      vec3 back = vec3(-sign(house.x) * beyond.x, ${number((SILL + HEAD) / 2)} - house.y, -sign(house.z) * beyond.y);
      float squared = dot(back, back);
      totalEmissiveRadiance += uNight * 1.1 * step(0.01, beyond.x + beyond.y) * max(0.0, dot(turn * entranceFace, back)) / sqrt(squared + 0.01) * smoothstep(5.2, 2.6, length(house.xz)) / (squared + 1.0) * diffuseColor.rgb * vec3(1.0, 0.8, 0.52);
    }
  }
  vec3 name = entrancePlace - ${vec(NAME_WALL.x, NAME_WALL.base, NAME_WALL.z)};
  name = vec3(name.x * ${number(NAME_WALL.nz)} - name.z * ${number(NAME_WALL.nx)}, name.y, name.x * ${number(NAME_WALL.nx)} + name.z * ${number(NAME_WALL.nz)});
  float bow = 2.0 * clamp(name.x / ${number(NAME_WALL.long)}, 0.0, 1.0) - 1.0;
  name.z += ${number(NAME_WALL.hollow)} * (1.0 - bow * bow);
  if (name.x > -0.4 && name.x < ${number(NAME_WALL.long + 0.4)} && name.y > -0.7 && name.y < 2.7 && name.z > -0.3 && name.z < 1.3) {
    vec3 face = vec3(entranceFace.x * ${number(NAME_WALL.nz)} - entranceFace.z * ${number(NAME_WALL.nx)}, entranceFace.y, entranceFace.x * ${number(NAME_WALL.nx)} + entranceFace.z * ${number(NAME_WALL.nz)});
    float wash = 0.0;
    for (int i = 0; i < ${FLOODS}; i++) {
      vec3 toFlood = vec3((float(i) + 0.5) * ${number(NAME_WALL.long / FLOODS)}, ${number(FLOOD_UP)}, ${number(FLOOD_OUT)}) - name;
      float squared = dot(toFlood, toFlood);
      wash += max(0.0, dot(face, toFlood)) / sqrt(squared + 0.01) / (squared + 0.6);
    }
    // The hedge stands so close to them that it would outshine the letters.
    totalEmissiveRadiance += uNight * 2.6 * mix(1.0, 0.35, smoothstep(0.15, 0.4, name.z)) * wash * diffuseColor.rgb * vec3(1.0, 0.84, 0.6);
  }
}
`;
