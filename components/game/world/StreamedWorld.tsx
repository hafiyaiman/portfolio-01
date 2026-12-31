"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { FileLoader, Group, Mesh, Texture, TextureLoader, type Box3, type Material } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { useQuality } from "../graphics/useGraphicsStore";
import { isPlain, setPlain } from "../graphics/plainShading";
import { useRehearsal, type Part } from "../graphics/rehearsal";
import type { Quality } from "../graphics/quality";
import { carBody } from "../physics/carBody";
import { useGameStore } from "../stores/useGameStore";
import type { CellEntry, Wanted, WorldManifest } from "./cells";
import { CellStreamer, type CellData } from "./CellStreamer";
import { worldGap } from "../breakaway/breakControl";
import { openWorld } from "../breakaway/openWorld";
import { fetchBytes } from "./fetchBytes";
import { groundNotReady, worldGround } from "./ground";
import { mergeGround, planMeshes, RAILS, ROADSIDE, TOLL_PLAZA, type MeshPlan } from "./mergeGround";
import { WarmMaterials } from "./warmMaterials";
import { configureGroundTexture, createWorldMaterials, disposeWorldMaterials, GROUND_TEXTURE } from "./worldMaterials";
import { streamAtlas, StreamedTexture, worldPerfFlag } from "./streamedTexture";
import { OCCLUDED_LAYER, Occluder, TerrainOcclusion } from "./terrainOcclusion";

const ROOT = "/maps/genting/world/";
const GROUND_BASE = "/maps/genting/scenery/ground-base.webp";
useLoader.preload(FileLoader, `${ROOT}manifest.json`);
useLoader.preload(TextureLoader, GROUND_BASE);
type Physics = Pick<ReturnType<typeof useRapier>, "world" | "rapier">;
type Collider = ReturnType<Physics["world"]["createCollider"]>;
type LiveCell = { data: CellData; meshes: Map<string, Mesh>; colliders: Collider[]; terrain: Occluder | null; terrainName: string | null };

const nextTask = () => new Promise<void>(resolve => setTimeout(resolve));

async function parseCell(key: string, bytes: ArrayBuffer, collisions: boolean): Promise<CellData> {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, "");
  const cell: CellData = { key, drawn: [], colliders: [] };
  for (const object of scene.children) {
    // GLTFLoader rewrites names with spaces; userData keeps the original.
    const name: string = object.userData.name;
    const geometry = (object as Mesh).geometry;
    if (!name.startsWith("Col_")) cell.drawn.push({ name, geometry });
    else {
      if (collisions) cell.colliders.push({
        name,
        vertices: geometry.attributes.position.array as Float32Array,
        indices: geometry.index!.array,
        friction: name === "Col_Rail" ? 0.25 : 0.85,
      });
      geometry.dispose();
    }
  }
  return cell;
}

function createMesh({ name, reflected, parts }: MeshPlan, drawn: CellData["drawn"], material: Material) {
  const sources = parts.map(part => drawn.find(d => d.name === part)!);
  const mesh = new Mesh(sources.length > 1 ? mergeGround(sources) : sources[0].geometry, material);
  mesh.name = name;
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  if (reflected) mesh.layers.enable(1);
  return mesh;
}

/** Draws a mesh once even when it is off screen, so its upload happens now
 * instead of together with many others when the camera turns. */
function uploadNow(mesh: Mesh) {
  mesh.frustumCulled = false;
  mesh.onAfterRender = () => {
    mesh.frustumCulled = true;
    mesh.onAfterRender = Mesh.prototype.onAfterRender;
  };
}

function applyShadows(mesh: Mesh, shadows: Quality["shadows"]) {
  mesh.castShadow = (mesh.name === RAILS || mesh.name === ROADSIDE || mesh.name === TOLL_PLAZA) && (shadows === "high" || shadows === "ultra");
}

type Props = {
  children?: ReactNode;
  /** Where the car will appear. The course loads around it until the car exists. */
  start: { x: number; z: number };
  /** Called when the ground under the car becomes ready to drive on, or stops being so. Without physics: when everything in view is there. */
  onReadyChange?: (ready: boolean) => void;
  /** Called once, when for the first time everything in view is there. */
  onComplete?: () => void;
};

/** Loads the course around the car, for drawing and collision. Mount inside <Physics>. */
export function StreamedWorld({ children, ...props }: Props) {
  const { world, rapier } = useRapier();
  return <WorldCells {...props} world={world} rapier={rapier}>{children}</WorldCells>;
}

/** Draws the same course around a fixed place without touching the driving scene or its physics. */
export function WorldCells({ children, start, onReadyChange, onComplete, world, rapier }: Props & Partial<Physics>) {
  const json = useLoader(FileLoader, `${ROOT}manifest.json`) as string;
  const manifest = useMemo(() => JSON.parse(json) as WorldManifest, [json]);
  const { materials: library } = useGLTF(`${ROOT}materials.glb?v=${manifest.revision}`);
  const groundBase = useLoader(TextureLoader, GROUND_BASE);
  const invalidate = useThree(state => state.invalidate);
  const { materials, ground, atlases } = useMemo(() => {
    const ground = new StreamedTexture(configureGroundTexture(groundBase.clone()), GROUND_TEXTURE, invalidate);
    const atlases = new Map<string, { stream: StreamedTexture; material: Material; keepUntil: number }>();
    const local = { ...library };
    for (const [name, material] of Object.entries(library)) {
      if (!("map" in material) || !material.map || !(material.map instanceof Texture)) continue;
      const stream = streamAtlas(material.map, ROOT, invalidate);
      if (!stream) continue;
      const clone = material.clone() as Material & { map: Texture };
      clone.map = stream.texture;
      local[name] = clone;
      atlases.set(name, { stream, material: clone, keepUntil: 0 });
    }
    return { materials: createWorldMaterials(local, ground.texture), ground, atlases };
  }, [library, groundBase, invalidate]);
  useEffect(() => () => {
    disposeWorldMaterials(materials);
    ground.dispose();
    for (const { stream, material } of atlases.values()) {
      stream.dispose();
      material.dispose();
    }
  }, [materials, ground, atlases]);
  const warm = useRef<WarmMaterials | null>(null);
  const quality = useQuality(), { shadows } = quality, plain = isPlain(quality);
  const viewDistance = world ? quality.viewDistance : Math.min(400, quality.viewDistance);
  const fullTextures = worldPerfFlag("fullTextures"), noOcclusion = worldPerfFlag("noOcclusion");
  const occlusion = useMemo(() => new TerrainOcclusion(), []);
  // Before the first of them is drawn.
  useLayoutEffect(() => setPlain(materials, plain), [materials, plain]);
  const rehearse = useCallback<Part>(next => {
    setPlain(materials, isPlain(next));
    return () => setPlain(materials, plain);
  }, [materials, plain]);
  useRehearsal(rehearse);
  const group = useRef<Group>(null);
  const live = useRef(new Map<string, LiveCell>());
  const streamer = useRef<CellStreamer | null>(null);
  const shadowSetting = useRef(shadows);
  const announced = useRef(false), completed = useRef(false);

  useEffect(() => {
    const root = group.current!;
    const cells = live.current;
    let parsing: Promise<unknown> = Promise.resolve();

    const load = async (entry: CellEntry, signal: AbortSignal) => {
      const bytes = await fetchBytes(`${ROOT}${entry.file}?v=${manifest.revision}`, signal);
      // One cell per task, so downloads that finish together do not decode in one long frame.
      const parsed = parsing.then(nextTask).then(() => {
        signal.throwIfAborted();
        return parseCell(entry.key, bytes, Boolean(world));
      });
      parsing = parsed.catch(() => {});
      return parsed;
    };

    const activate = (data: CellData, wanted: Wanted) => {
      let cell = cells.get(data.key);
      if (!cell) cells.set(data.key, cell = { data, meshes: new Map(), colliders: [], terrain: null, terrainName: null });
      if (world && rapier && wanted.collide && cell.colliders.length < data.colliders.length) {
        const { vertices, indices, friction } = data.colliders[cell.colliders.length];
        const shape = rapier.ColliderDesc.trimesh(vertices, Uint32Array.from(indices)).setFriction(friction);
        cell.colliders.push(world.createCollider(shape));
        if (cell.colliders.length < data.colliders.length) return false;
      } else if (!wanted.collide) removeColliders(cell);
      const plans = wanted.draw ? planMeshes(data.drawn.map(d => d.name), wanted.detail) : [];
      for (const [name, mesh] of cell.meshes) mesh.visible = plans.some(plan => plan.name === name);
      const terrainName = wanted.draw ? `Terrain_${wanted.detail}` : null;
      if (cell.terrainName !== terrainName) {
        cell.terrainName = terrainName;
        cell.terrain = null;
      }
      for (const plan of plans) {
        if (cell.meshes.has(plan.name)) continue;
        const mesh = createMesh(plan, data.drawn, materials[plan.material]);
        applyShadows(mesh, shadowSetting.current);
        uploadNow(mesh);
        cell.meshes.set(plan.name, mesh);
        root.add(mesh);
      }
    };

    const removeColliders = (cell: LiveCell) => {
      if (!world) return;
      for (const collider of cell.colliders) {
        // Physics frees its world before this cleanup runs on unmount.
        if (world.getCollider(collider.handle)) world.removeCollider(collider, true);
      }
      cell.colliders = [];
    };

    const deactivate = (key: string) => {
      const cell = cells.get(key);
      if (!cell) return;
      cells.delete(key);
      removeColliders(cell);
      if (cell.meshes.size) root.remove(...cell.meshes.values());
      const geometries = new Set([
        ...cell.data.drawn.map(({ geometry }) => geometry),
        ...Array.from(cell.meshes.values(), ({ geometry }) => geometry),
      ]);
      for (const geometry of geometries) geometry.dispose();
    };

    const current = new CellStreamer({ manifest, load, activate, deactivate, collisions: Boolean(world) });
    // Nor does the car go, or a race begin, behind the loading picture.
    const ready = (x: number, z: number) => !useGameStore.getState().loading && current.groundReady(x, z);
    streamer.current = current;
    if (world) worldGround.ready = ready;
    let mend = () => {};
    const open: typeof worldGap.open = ({ line }) => {
      const opened = openWorld(cells.values(), line, { world: world!, rapier: rapier! });
      mend = opened.mend;
      return opened.pieces;
    };
    const close = () => { mend(); mend = () => {}; };
    if (world && rapier) Object.assign(worldGap, { open, mend: close });
    invalidate();
    return () => {
      current.dispose();
      streamer.current = null;
      if (worldGround.ready === ready) worldGround.ready = groundNotReady;
      if (worldGap.open === open) Object.assign(worldGap, { open: () => [], mend: () => {} });
    };
  }, [manifest, materials, world, rapier, invalidate]);

  useEffect(() => {
    const root = group.current!;
    const created = warm.current = new WarmMaterials(materials);
    root.add(created.group);
    return () => {
      root.remove(created.group);
      created.dispose();
      warm.current = null;
    };
  }, [materials]);

  useEffect(() => warm.current?.restart(), [viewDistance, shadows, plain]);

  useEffect(() => {
    shadowSetting.current = shadows;
    for (const cell of live.current.values()) for (const mesh of cell.meshes.values()) applyShadows(mesh, shadows);
    invalidate();
  }, [shadows, invalidate]);

  // A paused canvas only renders on request.
  useEffect(() => invalidate(), [viewDistance, plain, invalidate]);

  // Before physics (-3), so the car's steps see this frame's collision state.
  useFrame(() => {
    const current = streamer.current;
    if (!current) return;
    const car = world ? carBody.current : null;
    const { x, z } = car?.translation() ?? start;
    const velocity = car?.linvel();
    const now = performance.now();
    // Several cells may share a frame while nobody drives: in a scene without physics, and behind the loading picture.
    const calm = !world || useGameStore.getState().loading;
    while (current.update(x, z, velocity?.x ?? 0, velocity?.z ?? 0, viewDistance) && calm && performance.now() < now + 12);
    const aheadX = x + (velocity?.x ?? 0) * 1.5, aheadZ = z + (velocity?.z ?? 0) * 1.5;
    ground.update(fullTextures || viewDistance >= 650);
    for (const [name, atlas] of atlases) {
      for (const cell of live.current.values()) {
        const mesh = cell.meshes.get(`Mat_${name}`);
        if (!mesh?.visible) continue;
        const bounds = mesh.geometry.boundingBox!;
        if (horizontalDistance(bounds, x, z) < 220 || horizontalDistance(bounds, aheadX, aheadZ) < 220) {
          atlas.keepUntil = now + 2500;
          break;
        }
      }
      atlas.stream.update(fullTextures || now < atlas.keepUntil);
    }
    if (current.busy) invalidate();
    else if (!completed.current) {
      completed.current = true;
      onComplete?.();
    }
    const ready = current.groundReady(x, z) && (Boolean(world) || !current.busy);
    warm.current?.frame(ready);
    if (ready !== announced.current) {
      announced.current = ready;
      onReadyChange?.(ready);
    }
  }, -3.5);

  // The follow camera and controls have both settled. Use its current pose on
  // every frame so camera cuts, look-around and teleports cannot reuse stale results.
  useFrame(({ camera }) => {
    if (noOcclusion) return;
    occlusion.begin(camera);
    const candidates = [];
    for (const cell of live.current.values()) {
      const source = cell.terrainName && cell.data.drawn.find(part => part.name === cell.terrainName);
      if (!source) continue;
      const { geometry } = source;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const bounds = geometry.boundingBox!;
      const distance = bounds.distanceToPoint(occlusion.eye);
      if (distance <= 480 && occlusion.inView(bounds)) candidates.push({ cell, geometry, distance });
    }
    candidates.sort((a, b) => a.distance - b.distance);
    let triangles = 18_000;
    for (const { cell, geometry } of candidates) {
      const count = geometry.index!.count / 3;
      if (count > triangles) continue;
      cell.terrain ??= new Occluder(geometry);
      occlusion.add(cell.terrain);
      triangles -= count;
    }
    for (const cell of live.current.values()) for (const mesh of cell.meshes.values()) {
      const bounds = mesh.geometry.boundingBox!;
      const hidden = mesh.visible && mesh.frustumCulled && !mesh.castShadow &&
        bounds.distanceToPoint(occlusion.eye) > 30 && occlusion.inView(bounds) && occlusion.hides(bounds);
      if (hidden) {
        mesh.layers.disable(0);
        mesh.layers.enable(OCCLUDED_LAYER);
      } else {
        mesh.layers.enable(0);
        mesh.layers.disable(OCCLUDED_LAYER);
      }
    }
  });

  return <>
    <group ref={group} />
    {children}
  </>;
}

function horizontalDistance({ min, max }: Box3, x: number, z: number) {
  return Math.hypot(Math.max(min.x - x, 0, x - max.x), Math.max(min.z - z, 0, z - max.z));
}
