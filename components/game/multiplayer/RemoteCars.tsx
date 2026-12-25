"use client";

import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html, useGLTF } from "@react-three/drei";
import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Quaternion, Vector3 } from "three";
import { frameStats } from "../graphics/frameStats";
import { blobTexture, filteredSky } from "../graphics/Lighting";
import { pavementHeightAt, placeBlob } from "../graphics/lightingSettings";
import { useQuality } from "../graphics/useGraphicsStore";
import { LOW_CAR_FILE } from "../models/carFit";
import { carBody } from "../physics/carBody";
import { S15 } from "../physics/s15Physics";
import { Bots, botPlayers } from "./bots";
import { buildOf, listener, remotes, serverClock, type Remote } from "./connection";
import { localCar } from "./localCar";
import { MAX_PLAYERS, numberedName } from "./protocol";
import { newPose, RemoteTrack } from "./remoteTrack";
import { buildRemoteBody, createRemoteParts, wheelMatrix, type RemoteBody } from "./remoteModel";
import { WarmCars } from "./WarmCars";
import { ghosted, nearest, shownAt } from "./remoteView";
import { inRoom, useRoomStore } from "./useRoomStore";
import styles from "./RemoteCars.module.css";

const TAG_DISTANCE = 200;
const POTATO_CARS = 4;

type Shown = {
  remote: Remote;
  build: string;
  body: RemoteBody;
  rolled: [front: number, rear: number];
  ghost: boolean;
};

function countBots() {
  if (typeof window === "undefined") return 0;
  const query = new URLSearchParams(window.location.search);
  return query.has("perf") ? Math.min(MAX_PLAYERS - 1, Math.max(0, Number(query.get("bots")) || 0)) : 0;
}

/** Friends' cars. They have no physics, so they drive on while this player is in the menu. */
export function RemoteCars() {
  const status = useRoomStore(state => state.status);
  const [bots] = useState(countBots);
  const testing = bots > 0 && status === "solo";
  if (!inRoom(status) && !testing) return null;
  return <LoadBoundary><Suspense fallback={null}><Cars bots={testing ? bots : 0} /></Suspense></LoadBoundary>;
}

class LoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { useGLTF.clear(LOW_CAR_FILE); }
  render() { return this.state.failed ? null : this.props.children; }
}

function createMeshes(parts: ReturnType<typeof createRemoteParts>) {
  const instanced = (geometry: InstancedMesh["geometry"], material: InstancedMesh["material"], count: number) => {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.count = 0;
    // The bounds of the instances change every frame.
    mesh.frustumCulled = false;
    return mesh;
  };
  const most = (MAX_PLAYERS - 1) * 4, texture = blobTexture();
  const shadow = new MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const blobs = instanced(new PlaneGeometry(2.5, 5.2), shadow, MAX_PLAYERS - 1);
  blobs.renderOrder = 2;
  const wheels = parts.wheels.map(({ geometry, material }) => instanced(geometry, material, most));
  const ghostWheels = parts.wheels.map(({ geometry, ghost }) => instanced(geometry, ghost, most));
  return {
    wheels, ghostWheels, blobs, all: [...wheels, ...ghostWheels, blobs],
    dispose() {
      for (const mesh of [...wheels, ...ghostWheels, blobs]) mesh.dispose();
      blobs.geometry.dispose();
      shadow.dispose();
      texture.dispose();
    },
  };
}

const matrix = new Matrix4(), carMatrix = new Matrix4(), ONE = new Vector3(1, 1, 1);
const own = new Vector3(), ownTurn = new Quaternion(), up = new Vector3(), back = new Vector3(), side = new Vector3();
const ground = { point: new Vector3(), normal: new Vector3() };

function Cars({ bots: botCount }: { bots: number }) {
  const { scene } = useGLTF(LOW_CAR_FILE);
  const quality = useQuality();
  const players = useRoomStore(state => state.players);
  const three = useThree(state => state.get);
  const root = useRef<Group>(null);
  const shown = useRef(new Map<number, Shown>());
  const tags = useRef(new Map<number, { place: Group | null; label: HTMLDivElement | null }>());
  const warming = useRef<WarmCars | null>(null);
  const lastFrame = useRef(0);
  const parts = useMemo(() => createRemoteParts(scene), [scene]);
  const meshes = useMemo(() => createMeshes(parts), [parts]);

  useEffect(() => () => { meshes.dispose(); parts.dispose(); }, [meshes, parts]);

  useEffect(() => {
    const cars = shown.current;
    // The local car's live reflection belongs to another place, and its size follows the
    // graphics level, which would rebuild these shaders in the middle of a drive.
    const generator = new PMREMGenerator(three().gl), sky = filteredSky(generator);
    parts.setEnvironment(sky.texture);
    return () => {
      for (const { body } of cars.values()) { body.group.removeFromParent(); body.dispose(); }
      cars.clear();
      sky.dispose();
      generator.dispose();
    };
  }, [parts, three]);

  // Other shadows need other shaders.
  useEffect(() => {
    const { gl, camera, scene: world } = three();
    const warm = new WarmCars(parts, meshes.wheels, meshes.ghostWheels, meshes.blobs, group => gl.compile(group, camera, world));
    warming.current = warm;
    return () => {
      warming.current = null;
      warm.dispose();
    };
  }, [parts, meshes, three, quality.shadows]);

  const bots = useMemo(() => (botCount ? new Bots(botCount) : null), [botCount]);
  useEffect(() => {
    if (!botCount) return;
    const list = botPlayers(botCount), now = performance.now();
    serverClock.reset();
    serverClock.addSample(now, now, now);
    for (const player of list) remotes.set(player.slot, { player, track: new RemoteTrack(), pose: newPose(), drawn: false });
    useRoomStore.setState({ players: list });
  }, [botCount]);

  useFrame(({ camera }) => {
    const parent = root.current;
    if (!parent) return;
    warming.current?.frame(parent);
    const now = frameStats.now, dt = Math.min(0.25, Math.max(0, (now - lastFrame.current) / 1000));
    lastFrame.current = now;
    bots?.step(now, localCar.state.routeDistance ?? 0, state => remotes.get(state.slot)?.track.push(state));
    listener.position.copy(camera.position);
    listener.rotation.copy(camera.quaternion);

    const body = carBody.current;
    if (body) { own.copy(body.translation()); ownTurn.copy(body.rotation()); }
    const serverNow = serverClock.now(now), cars = shown.current, near: [number, number][] = [];
    for (const [slot, remote] of remotes) {
      const { latest } = remote.track;
      // A new car has no drawn place yet, and starting far would show it late for seconds.
      const [x, , z] = remote.pose.position.lengthSq() || !latest ? remote.pose.position : latest.position;
      const distance = Math.hypot(x - own.x, z - own.z);
      const seen = remote.track.sample(serverNow, distance, dt, remote.pose);
      const away = Math.hypot(remote.pose.position.x - own.x, remote.pose.position.z - own.z);
      remote.drawn = seen && shownAt(remote.drawn, away, quality.viewDistance);
      if (remote.drawn) near.push([slot, away]);
    }
    if (quality.vegetation === "potato" && near.length > POTATO_CARS) {
      const kept = nearest(near, POTATO_CARS);
      for (const [slot] of near) if (!kept.has(slot)) remotes.get(slot)!.drawn = false;
    }

    for (const [slot, car] of cars) {
      const remote = remotes.get(slot);
      if (remote === car.remote && remote.player.build === car.build) continue;
      car.body.group.removeFromParent();
      car.body.dispose();
      cars.delete(slot);
    }

    let built = false, wheels = 0, ghostWheels = 0, blobs = 0;
    for (const [slot, remote] of remotes) {
      let car = cars.get(slot);
      // Merging a car takes some milliseconds, so one per frame.
      if (!car && remote.drawn && !built) {
        built = true;
        car = { remote, build: remote.player.build, body: buildRemoteBody(parts, buildOf(remote.player)), rolled: [0, 0], ghost: false };
        cars.set(slot, car);
        parent.add(car.body.group);
      }
      const tag = tags.current.get(slot), { pose } = remote, state = remote.track.latest;
      const tagged = remote.drawn && pose.position.distanceTo(camera.position) < TAG_DISTANCE;
      if (tag?.place) tag.place.position.copy(pose.position);
      if (tag?.label) {
        tag.label.style.display = tagged ? "" : "none";
        tag.label.dataset.paused = String(state?.status === "paused");
      }
      if (!car) continue;
      car.body.group.visible = remote.drawn;
      if (!remote.drawn || !state) continue;

      const { group } = car.body;
      group.position.copy(pose.position);
      group.quaternion.copy(pose.rotation);
      car.body.setLamps(state.braking, state.reversing);
      const ghost = ghosted(car.ghost, pose.position, own, ownTurn, camera.position);
      if (ghost !== car.ghost) car.body.setGhost((car.ghost = ghost));

      const forward = pose.velocity.dot(back.set(0, 0, 1).applyQuaternion(pose.rotation));
      car.rolled[0] = (car.rolled[0] + (forward / S15.radius) * dt) % (Math.PI * 2);
      const turning = pose.velocity.lengthSq() > 0 || state.throttle > 0 ? state.rearOmega : 0;
      car.rolled[1] = (car.rolled[1] + turning * dt) % (Math.PI * 2);
      carMatrix.compose(pose.position, pose.rotation, ONE);
      const target = ghost ? meshes.ghostWheels : meshes.wheels;
      for (let i = 0; i < 4; i++) {
        wheelMatrix(i, state.steer, car.rolled[i < 2 ? 0 : 1], matrix).premultiply(carMatrix);
        const at = ghost ? ghostWheels++ : wheels++;
        for (const mesh of target) mesh.setMatrixAt(at, matrix);
      }

      if (quality.shadows === "off") continue;
      up.set(0, 1, 0).applyQuaternion(pose.rotation);
      if (placeBlob(ground, pose.position, up, state.status === "paused" || state.contacts ? 4 : 0, pavementHeightAt, S15.cgHeight) < 0.3) continue;
      side.crossVectors(ground.normal, back.set(0, 0, 1).applyQuaternion(pose.rotation));
      if (side.lengthSq() < 0.01) continue;
      side.normalize();
      back.crossVectors(ground.normal, side);
      matrix.makeBasis(side, back, ground.normal).setPosition(ground.point.addScaledVector(ground.normal, 0.05));
      meshes.blobs.setMatrixAt(blobs++, matrix);
    }
    const finish = (mesh: InstancedMesh, count: number) => {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    };
    meshes.wheels.forEach(mesh => finish(mesh, wheels));
    meshes.ghostWheels.forEach(mesh => finish(mesh, ghostWheels));
    finish(meshes.blobs, blobs);
    // After physics (-3), before the local wheels (-2.5) and the camera (-2).
  }, -2.6);

  return <>
    <group ref={root} dispose={null} />
    {meshes.all.map(mesh => <primitive key={mesh.uuid} object={mesh} dispose={null} />)}
    {players.map(({ slot, ...player }) => <group key={slot} ref={place => {
      const tag = tags.current.get(slot) ?? { place: null, label: null };
      tags.current.set(slot, { ...tag, place });
    }}>
      {/* Below the HUD (10). The default would cover the menu. */}
      <Html position={[0, 1.4, 0]} center zIndexRange={[5, 0]} pointerEvents="none">
        <div ref={label => {
          const tag = tags.current.get(slot) ?? { place: null, label: null };
          tags.current.set(slot, { ...tag, label });
        }} className={styles.tag} style={{ display: "none" }} aria-hidden="true">{numberedName({ slot, ...player })}<span> paused</span></div>
      </Html>
    </group>)}
  </>;
}
