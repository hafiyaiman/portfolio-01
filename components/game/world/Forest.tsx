"use client";

import { useEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import { invalidate, useFrame, useLoader } from "@react-three/fiber";
import { BufferGeometry, DoubleSide, DynamicDrawUsage, FileLoader, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedMesh, Mesh, MeshLambertMaterial, ShaderChunk, Vector2, Vector3, type Camera, type MeshStandardMaterial } from "three";
import { wetUniforms } from "../graphics/wetRoad";
import { BEACONS_AT, LAMPS_AT, nightUniforms } from "../graphics/nightLights";
import { BytesLoader } from "./BytesLoader";
import type { Level, Quality } from "../graphics/quality";
import { useQuality } from "../graphics/useGraphicsStore";
import { ForestTiles, readClimbForest, type ClimbForest } from "./climbForest";
import { binTrees, countInstances, fillInstances, ForestView, plantKind, prepareTrees, readPlants, roomFor, TREE_DETAILS, TREE_VARIANTS, VEGETATION, type PlantKind, type Tree, type TreeCell, type TreeDetail } from "./forestCells";
import { streamAtlas, worldPerfFlag } from "./streamedTexture";

const SCENERY = "/maps/genting/scenery/";
const MODELS = `${SCENERY}rainforest.glb?v=3`;
const PLANTS = `${SCENERY}plants.bin?v=23`;
const CLIMB = `${SCENERY}climb-forest.bin?v=24`;
const TREES = "/maps/genting/blender/forest.json?v=3";
useLoader.preload(FileLoader, TREES);
useLoader.preload(BytesLoader, [PLANTS, CLIMB]);
const DETAIL_NODES: Record<TreeDetail, string> = { near: "Near_", mid: "Mid_", far: "Far_" };
/** Selects the distance at which the vertex shader shrinks a plant away. */
const FADE_GROUPS: Record<PlantKind, number> = { tree: 0, clump: 0, undergrowth: 1, verge: 2 };

type Models = { geometry: Record<TreeDetail, (BufferGeometry | null)[]>; source: MeshStandardMaterial };
type Layer = { meshes: (InstancedMesh | null)[]; arrays: Float32Array[]; counts: number[] };
const NONE = new Float32Array();

function readModels(scene: Group): Models {
  scene.updateMatrixWorld(true);
  let source: MeshStandardMaterial | null = null;
  const read = (detail: TreeDetail) => Array.from({ length: TREE_VARIANTS }, (_, variant) => {
    const mesh = scene.getObjectByName(`${DETAIL_NODES[detail]}${variant}`);
    if (!(mesh instanceof Mesh)) return null;
    source ??= mesh.material as MeshStandardMaterial;
    const geometry = (mesh.geometry as BufferGeometry).clone().applyMatrix4(mesh.matrixWorld);
    const { count } = geometry.attributes.position;
    return geometry.setAttribute("fadeGroup", new Float32BufferAttribute(new Float32Array(count).fill(FADE_GROUPS[plantKind(variant)]), 1));
  });
  const geometry = { near: read("near"), mid: read("mid"), far: read("far") };
  if (!source) throw new Error("The rainforest file has no plant models");
  return { geometry, source };
}

/** One material for every plant. Colour, sway and fading come from the instance position, so they cost no draw call. */
class PlantMaterial extends MeshLambertMaterial {
  readonly time = { value: 0 };
  /** How much wind there is: a breath on a dry day, and gusts with the rain. */
  readonly wind = { value: 0.35 };
  /** Metres at which undergrowth and verge plants are gone. */
  readonly reach = { value: new Vector2(1, 1) };

  constructor({ name, map, alphaTest }: MeshStandardMaterial) {
    super({ name, map, alphaTest, vertexColors: true, side: DoubleSide });
    this.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { plantTime: this.time, plantWind: this.wind, plantReach: this.reach }, nightUniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>
          attribute float fadeGroup;
          uniform float plantTime, plantWind;
          uniform vec2 plantReach;
          varying float vPlantLamp;
          varying float vPlantBeacon;
          ${LAMPS_AT}${BEACONS_AT}`)
        .replace("#include <color_vertex>", `#include <color_vertex>
          vec2 plantSpot = instanceMatrix[3].xz;
          vec3 plantMix = fract(plantSpot.xyx * 0.1031);
          plantMix += dot(plantMix, plantMix.yzx + 33.33);
          float plantTone = fract((plantMix.x + plantMix.y) * plantMix.z);
          float plantStand = 0.5 + 0.5 * sin(plantSpot.x * 0.021 + 2.0 * sin(plantSpot.y * 0.017));
          vColor.rgb *= mix(vec3(0.76, 0.86, 0.88), vec3(1.2, 1.12, 0.88), 0.65 * plantTone + 0.35 * plantStand);`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          float plantPhase = dot(plantSpot, vec2(0.09, 0.07));
          transformed.xz += 0.007 * transformed.y * vec2(sin(plantTime * 1.1 + plantPhase), cos(plantTime * 0.8 + plantPhase * 1.3));
          // Gusts run over the forest: crowns lean with them, and leaves tremble.
          float plantGust = plantWind * (0.3 + 0.7 * pow(0.5 + 0.5 * sin(dot(plantSpot, vec2(0.031, 0.023)) - plantTime * 0.9), 2.0));
          transformed.xz += plantGust * (0.008 * transformed.y * vec2(sin(plantTime * 1.9 + plantPhase * 2.0), cos(plantTime * 1.5 + plantPhase))
            + 0.014 * smoothstep(0.3, 3.0, transformed.y) * sin(plantTime * vec2(6.1, 5.3) + position.xz * 3.1 + position.y * 2.3 + plantPhase));
          if (fadeGroup > 0.5) {
            float plantEnd = fadeGroup > 1.5 ? plantReach.y : plantReach.x;
            transformed *= 1.0 - smoothstep(0.75 * plantEnd, plantEnd, distance(instanceMatrix[3].xyz, cameraPosition));
          }
          vec3 plantPlace = (instanceMatrix * vec4(transformed, 1.0)).xyz;
          vPlantLamp = lampsAt(plantPlace);
          vPlantBeacon = beaconsAt(plantPlace);`);
      // Leaf cards carry the normals of the whole crown, which must not turn over on their back faces.
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          uniform vec3 uLampColor;
          varying float vPlantLamp, vPlantBeacon;`)
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
          reflectedLight.directDiffuse += vPlantLamp * uLampColor * material.diffuseColor;
          // Leaves hold little blue of their own.
          reflectedLight.directDiffuse += vPlantBeacon * vec3(0.03, 0.2, 1.0) * mix(material.diffuseColor, vec3(dot(material.diffuseColor, vec3(0.333))), 0.6);`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          float plantLight = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          diffuseColor.rgb = 0.86 * mix(plantLight * vec3(1.04, 1.0, 0.86), diffuseColor.rgb, 0.78);`)
       .replace("#include <normal_fragment_begin>",
        ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""));
    };
  }

  customProgramCacheKey() {
    return "rainforest-5";
  }
}

/** Draws every plant from one instanced mesh per variant and detail, all with one material. Buffers hold what is shown, not the whole forest. */
class ForestRenderer {
  readonly group = new Group();
  private readonly view: ForestView;
  /** Plants of the climb, unpacked around the camera. */
  private readonly tiles: ForestTiles;
  private readonly material: PlantMaterial;
  private readonly layers: Record<TreeDetail, Layer>;
  /** Trees around the car that only the live reflection camera sees (layer 1). */
  private readonly reflection: Layer;
  private readonly eye = new Vector3();
  private readonly atlas;
  private keepAtlasUntil = 0;

  constructor(cells: TreeCell[], climb: ClimbForest, { geometry, source }: Models) {
    this.view = new ForestView(cells);
    this.tiles = new ForestTiles(climb);
    this.material = new PlantMaterial(source);
    this.atlas = source.map && streamAtlas(source.map, SCENERY, invalidate);
    if (this.atlas) this.material.map = this.atlas.texture;
    const createLayer = (detail: TreeDetail, reflected = false): Layer => {
      const meshes = geometry[detail].map((model, variant) => {
        if (!model) return null;
        const mesh = new InstancedMesh(model, this.material, 0);
        mesh.name = `Forest_${reflected ? "reflected" : detail}_${variant}`;
        mesh.visible = false;
        // Cells are culled before they reach the buffers, and the bounds change with them.
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        if (reflected) mesh.layers.set(1);
        this.group.add(mesh);
        return mesh;
      });
      return { meshes, arrays: meshes.map(() => NONE), counts: new Array<number>(TREE_VARIANTS).fill(0) };
    };
    this.layers = { near: createLayer("near"), mid: createLayer("mid"), far: createLayer("far") };
    this.reflection = createLayer("far", true);
  }

  /** Returns true when plant positions changed. */
  update(camera: Camera, { vegetation, viewDistance }: Quality, delta: number) {
    this.material.wind.value = 0.35 + 1.65 * wetUniforms.uRain.value;
    this.material.time.value += Math.min(delta, 0.1);
    const { x, z } = this.eye.setFromMatrixPosition(camera.matrixWorld);
    const tiles = this.tiles.update(x, z, viewDistance);
    if (tiles) this.view.replace(tiles.removed, tiles.added);
    const changed = this.view.update(camera, vegetation, viewDistance);
    let filled = changed.reflected || tiles !== null;
    for (const detail of TREE_DETAILS) {
      if (!changed[detail]) continue;
      this.fill(this.layers[detail], this.view.details, detail, vegetation);
      filled = true;
    }
    if (changed.reflected) this.fill(this.reflection, this.view.reflected, "far", vegetation);
    return filled;
  }

  updateAtlas(vegetation: Level, fullTextures: boolean) {
    if (!this.atlas) return;
    const now = performance.now();
    if (vegetation !== "potato" && vegetation !== "low" && this.layers.near.counts.some(Boolean)) this.keepAtlasUntil = now + 2500;
    this.atlas.update(fullTextures || now < this.keepAtlasUntil);
  }

  private fill({ meshes, arrays, counts }: Layer, details: readonly (TreeDetail | null)[], detail: TreeDetail, level: Level) {
    const { cells } = this.view;
    countInstances(cells, details, detail, level, counts);
    meshes.forEach((mesh, variant) => {
      const room = arrays[variant].length / 16, wanted = roomFor(counts[variant], room);
      if (!mesh || wanted === room) return;
      // Frees the old buffer on the graphics card; the mesh itself stays usable.
      mesh.dispose();
      arrays[variant] = new Float32Array(wanted * 16);
      mesh.instanceMatrix = new InstancedBufferAttribute(arrays[variant], 16).setUsage(DynamicDrawUsage);
    });
    fillInstances(cells, details, detail, level, arrays, counts);
    for (let variant = 0; variant < TREE_VARIANTS; variant++) {
      const count = counts[variant], mesh = meshes[variant];
      if (!mesh) continue;
      mesh.count = count;
      mesh.visible = count > 0;
      if (!count) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  setQuality({ vegetation, shadows }: Quality) {
    const { near, mid, undergrowth, verge } = VEGETATION[vegetation];
    this.material.reach.value.set(undergrowth, verge);
    // Only the closest detail in use casts: the shadow pass draws it a second time.
    const caster: TreeDetail | null = shadows !== "high" && shadows !== "ultra" ? null : near ? "near" : mid ? "mid" : "far";
    for (const detail of TREE_DETAILS) this.layers[detail].meshes.forEach((mesh, variant) => {
      if (mesh) mesh.castShadow = detail === caster && plantKind(variant) !== "verge";
    });
  }

  /** Frees GPU memory. The arrays stay, so the renderer still works if React mounts it again. */
  dispose() {
    for (const { meshes } of [...Object.values(this.layers), this.reflection]) for (const mesh of meshes) {
      mesh?.geometry.dispose();
      mesh?.dispose();
    }
    this.atlas?.dispose();
    this.material.dispose();
  }
}

export function Forest({ distanceLimit }: { distanceLimit?: Quality["viewDistance"] } = {}) {
  const selected = useQuality();
  const quality = useMemo(() => distanceLimit === undefined || selected.viewDistance <= distanceLimit ? selected :
    { ...selected, viewDistance: distanceLimit }, [selected, distanceLimit]);
  const fullTextures = worldPerfFlag("fullTextures");
  const { scene } = useGLTF(MODELS);
  const json = useLoader(FileLoader, TREES);
  const [plants, climb] = useLoader(BytesLoader, [PLANTS, CLIMB]) as unknown as ArrayBuffer[];
  const forest = useMemo(() => {
    const packed = readClimbForest(climb), trees = prepareTrees(JSON.parse(json as string) as Tree[], packed.moves);
    return new ForestRenderer(binTrees([...trees, ...readPlants(plants)]), packed, readModels(scene));
  }, [scene, json, plants, climb]);

  useEffect(() => () => forest.dispose(), [forest]);
  useEffect(() => {
    forest.setQuality(quality);
    // While paused the canvas draws only on request.
    invalidate();
  }, [forest, quality]);
  // Default priority runs after the follow camera (-2) and its controls (-1).
  useFrame(({ camera }, delta) => {
    // Three.js skips one upload for trees that stopped casting shadows in this
    // frame, so a paused canvas needs a second frame to show them correctly.
    if (forest.update(camera, quality, delta)) invalidate();
    forest.updateAtlas(quality.vegetation, fullTextures);
  });

  return <primitive object={forest.group} dispose={null} />;
}
