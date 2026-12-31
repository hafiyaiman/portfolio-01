import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Color, type Texture, type Vector3 } from "three";
import { MAX_PLAYERS } from "../multiplayer/protocol.ts";

const PUFFS = 34, MOST = PUFFS * MAX_PLAYERS, WHITE = new Color("#e9eeef"), DARK = new Color("#39434c");

const VERTEX = /* glsl */ `
attribute vec4 puff;
attribute vec3 look;
varying vec2 vUv;
varying float vAlpha;
varying float vHigh;
void main() {
  vec4 centre = viewMatrix * vec4(puff.xyz, 1.0);
  float c = cos(look.y), s = sin(look.y);
  vec2 corner = mat2(c, s, -s, c) * position.xy * puff.w;
  // Never in the eye of who drives through it.
  vAlpha = look.x * smoothstep(1.5, 6.0, -centre.z);
  vUv = position.xy + 0.5;
  // Metres above the road, where it would cut the picture off.
  vHigh = puff.y + corner.y - look.z;
  centre.xy += corner;
  gl_Position = projectionMatrix * centre;
}
`;
const FRAGMENT = /* glsl */ `
uniform sampler2D puffMap;
uniform vec3 uColor;
varying vec2 vUv;
varying float vAlpha;
varying float vHigh;
void main() {
  float alpha = texture2D(puffMap, vUv).a * vAlpha * smoothstep(-0.35, 0.35, vHigh);
  gl_FragColor = vec4(uColor, alpha);
  #include <colorspace_fragment>
}
`;

/** Banks of mist round the cars of others, which everybody sees. */
export class MistBank {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private count = 0;

  constructor(map: Texture) {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    geometry.setAttribute("puff", new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage));
    geometry.setAttribute("look", new InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(DynamicDrawUsage));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = 0;
    this.mesh = new Mesh(geometry, new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, toneMapped: false, uniforms: { puffMap: { value: map }, uColor: { value: new Color() } } }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.name = "Mist banks";
  }

  begin() { this.count = 0; }

  /** `at` is the middle of the car and `road` the height of the road there. Without motion the puffs stay as they are, and only fade. */
  wrap(at: Vector3, road: number, share: number, seconds: number, still: boolean) {
    const { puff, look } = this.mesh.geometry.attributes as Record<string, InstancedBufferAttribute>, time = still ? 0 : seconds;
    for (let i = 0; i < PUFFS && this.count < MOST; i++, this.count++) {
      const chance = (i * 0.618034) % 1, ring = Math.sqrt((i + 0.5) / PUFFS), way = i % 2 ? 1 : -1;
      const angle = i * 2.39996 + time * way * (0.35 + 0.3 * chance), away = 0.5 + 2.9 * ring, high = 0.35 + 0.95 * chance * (1.2 - 0.5 * ring) + 0.12 * Math.sin(time * 1.1 + i);
      puff.setXYZW(this.count, at.x + Math.cos(angle) * away, road + high, at.z + Math.sin(angle) * away, (2.8 + 1.6 * chance) * (still ? 1 : 0.7 + 0.3 * share));
      look.setXYZ(this.count, 0.55 * share, i + time * way * 0.25, road);
    }
  }

  /** In the colour of the air, a little lighter, so that it also shows at night. */
  end(air: Color | null) {
    const { geometry, material } = this.mesh;
    this.mesh.visible = this.count > 0;
    geometry.instanceCount = this.count;
    if (!this.count) return;
    geometry.attributes.puff.needsUpdate = geometry.attributes.look.needsUpdate = true;
    const color = material.uniforms.uColor.value as Color;
    if (air) color.copy(air); else color.copy(WHITE);
    color.lerp(WHITE, 0.6 * Math.min(1, 1.6 * color.g));
    color.setRGB(Math.max(color.r, DARK.r), Math.max(color.g, DARK.g), Math.max(color.b, DARK.b));
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
