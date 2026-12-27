"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { FileLoader, Group, Mesh, TextureLoader, type Material } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { useQuality } from "../graphics/useGraphicsStore";
import { isPlain, setPlain } from "../graphics/plainShading";
import type { Quality } from "../graphics/quality";
import { carBody } from "../physics/carBody";
import type { CellEntry, Wanted, WorldManifest } from "./cells";
import { CellStreamer, type CellData } from "./CellStreamer";
import { fetchBytes } from "./fetchBytes";
import { groundNotReady, worldGround } from "./ground";
import { mergeGround, planMeshes, RAILS, ROADSIDE, TOLL_PLAZA, type MeshPlan } from "./mergeGround";
import { WarmMaterials } from "./warmMaterials";
import { configureGroundTexture, createWorldMaterials, disposeWorldMaterials, GROUND_TEXTURE } from "./worldMaterials";

const ROOT = "/maps/genting/world/";
useLoader.preload(FileLoader, `${ROOT}manifest.json`);
useLoader.preload(TextureLoader, GROUND_TEXTURE);
type Collider = ReturnType<ReturnType<typeof useRapier>["world"]["createCollider"]>;
type LiveCell = { data: CellData; meshes: Map<string, Mesh>; colliders: Collider[] };

const nextTask = () => new Promise<void>(resolve => setTimeout(resolve));

async function parseCell(key: string, bytes: ArrayBuffer): Promise<CellData> {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, "");
  const cell: CellData = { key, drawn: [], colliders: [] };
  for (const object of scene.children) {
    // GLTFLoader rewrites names with spaces; userData keeps the original.
    const name: string = object.userData.name;
    const geometry = (object as Mesh).geometry;
    if (!name.startsWith("Col_")) cell.drawn.push({ name, geometry });
    else cell.colliders.push({
      name,
      vertices: geometry.attributes.position.array as Float32Array,
      indices: geometry.index!.array,
      friction: name === "Col_Rail" ? 0.25 : 0.85,
    });
  }
  return cell;
}

function createMesh({ name, reflected, parts }: MeshPlan, drawn: CellData["drawn"], material: Material) {
  const sources = parts.map(part => drawn.find(d => d.name === part)!);
  const mesh = new Mesh(sources.length > 1 ? mergeGround(sources) : sources[0].geometry, material);
  mesh.name = name;
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  if (reflected) mesh.layers.enable(1);
  return mesh;
}

/** Draws a mesh once even when it is off screen, so its upload happens now
 * instead of together with many others when the camera turns. */
function uploadNow(mesh: Mesh) {
  mesh.frustumCulled = false;
  mesh.onAfterRender = () => {
    mesh.frustumCulled = true;
  };
}

function applyShadows(mesh: Mesh, shadows: Quality["shadows"]) {
  mesh.castShadow = (mesh.name === RAILS || mesh.name === ROADSIDE || mesh.name === TOLL_PLAZA) && (shadows === "high" || shadows === "ultra");
}

type Props = {
  children?: ReactNode;
  /** Where the car will appear. The course loads around it until the car exists. */
  start: { x: number; z: number };
  /** Called when the ground under the car becomes ready to drive on, or stops being so. */
  onReadyChange?: (ready: boolean) => void;
};

/** Loads the course around the car, for drawing and collision. Mount inside <Physics>. */
export function StreamedWorld({ children, start, onReadyChange }: Props) {
  const json = useLoader(FileLoader, `${ROOT}manifest.json`) as string;
  const manifest = useMemo(() => JSON.parse(json) as WorldManifest, [json]);
  const { materials: library } = useGLTF(`${ROOT}materials.glb?v=${manifest.revision}`);
  const ground = useLoader(TextureLoader, GROUND_TEXTURE);
  const materials = useMemo(() => {
    configureGroundTexture(ground);
    return createWorldMaterials(library, ground);
  }, [library, ground]);
  useEffect(() => () => disposeWorldMaterials(materials), [materials]);
  const warm = useRef<WarmMaterials | null>(null);
  const { world, rapier } = useRapier();
  const invalidate = useThree(state => state.invalidate);
  const quality = useQuality(), { viewDistance, shadows } = quality, plain = isPlain(quality);
  // Before the first of them is drawn.
  useLayoutEffect(() => setPlain(materials, plain), [materials, plain]);
  const group = useRef<Group>(null);
  const live = useRef(new Map<string, LiveCell>());
  const streamer = useRef<CellStreamer | null>(null);
  const shadowSetting = useRef(shadows);
  const announced = useRef(false);

  useEffect(() => {
    const root = group.current!;
    const cells = live.current;
    let parsing: Promise<unknown> = Promise.resolve();

    const load = async (entry: CellEntry, signal: AbortSignal) => {
      const bytes = await fetchBytes(`${ROOT}${entry.file}?v=${manifest.revision}`, signal);
      // One cell per task, so downloads that finish together do not decode in one long frame.
      const parsed = parsing.then(nextTask).then(() => {
        signal.throwIfAborted();
        return parseCell(entry.key, bytes);
      });
      parsing = parsed.catch(() => {});
      return parsed;
    };

    const activate = (data: CellData, wanted: Wanted) => {
      let cell = cells.get(data.key);
      if (!cell) cells.set(data.key, cell = { data, meshes: new Map(), colliders: [] });
      if (wanted.collide && cell.colliders.length < data.colliders.length) {
        const { vertices, indices, friction } = data.colliders[cell.colliders.length];
        const shape = rapier.ColliderDesc.trimesh(vertices, Uint32Array.from(indices)).setFriction(friction);
        cell.colliders.push(world.createCollider(shape));
        if (cell.colliders.length < data.colliders.length) return false;
      } else if (!wanted.collide) removeColliders(cell);
      const plans = wanted.draw ? planMeshes(data.drawn.map(d => d.name), wanted.detail) : [];
      for (const [name, mesh] of cell.meshes) mesh.visible = plans.some(plan => plan.name === name);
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
      root.remove(...cell.meshes.values());
      // The materials are shared by every cell and stay.
      for (const { geometry } of cell.data.drawn) geometry.dispose();
      for (const { geometry } of cell.meshes.values()) geometry.dispose();
    };

    const current = new CellStreamer({ manifest, load, activate, deactivate });
    const ready = (x: number, z: number) => current.groundReady(x, z);
    streamer.current = current;
    worldGround.ready = ready;
    invalidate();
    return () => {
      current.dispose();
      streamer.current = null;
      if (worldGround.ready === ready) worldGround.ready = groundNotReady;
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
    const { x, z } = carBody.current?.translation() ?? start;
    const velocity = carBody.current?.linvel();
    current.update(x, z, velocity?.x ?? 0, velocity?.z ?? 0, viewDistance);
    if (current.busy) invalidate();
    const ready = current.groundReady(x, z);
    warm.current?.frame(ready);
    if (ready !== announced.current) {
      announced.current = ready;
      onReadyChange?.(ready);
    }
  }, -3.5);

  return <>
    <group ref={group} />
    {children}
  </>;
}
