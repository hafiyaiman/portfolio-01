"use client";

import { forPicture } from "../graphics/picture";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html, useGLTF } from "@react-three/drei";
import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3, type Object3D } from "three";
import { frameStats } from "../graphics/frameStats";
import { blobTexture, borrowSky, returnSky, useDaylightStep } from "../graphics/Lighting";
import { pavementHeightAt, placeBlob } from "../graphics/lightingSettings";
import { daylight } from "../graphics/nightLights";
import { addBeacon } from "../graphics/beaconCast";
import { addTail } from "../graphics/wetRoad";
import { useQuality } from "../graphics/useGraphicsStore";
import { CAR_IDS, CARS } from "../garage/cars";
import { isPolice, type CarId } from "../garage/catalog";
import { LoadBoundary } from "../models/LoadBoundary";
import { carBody } from "../physics/carBody";
import { Bots, botPlayers } from "./bots";
import { packNow, slotShielded, slotTopped } from "../packs/packControl";
import { meetCars, solidCar } from "../packs/bumpControl";
import { inPackRace } from "../race/useRaceStore";
import { buildOf, listener, remotes, serverClock, type Remote } from "./connection";
import { FriendLights, fogDensity, highBeams } from "./friendLights";
import { localCar } from "./localCar";
import { lightsOf, MAX_PLAYERS, numberedName } from "./protocol";
import { newPose, RemoteTrack } from "./remoteTrack";
import { calmBeacons } from "../models/beacons";
import { buildRemoteBody, createRemoteParts, wheelMatrix, type RemoteBody, type RemoteParts } from "./remoteModel";
import { WarmCars } from "./WarmCars";
import { closeUp, ghosted, nearest, shownAt } from "./remoteView";
import { inRoom, useRoomStore } from "./useRoomStore";
import { isComputer, isPartner, useTandemStore } from "../tandem/tandemControl";
import { CarEmote } from "../ui/CarEmotes";
import styles from "./RemoteCars.module.css";
import { FIRST_UNIT, LAST_UNIT } from "../chase/chaseMessages";
import { trafficExtra } from "../chase/chaseCars";
import { TrafficExtra } from "../chase/TrafficExtra";
import { useChaseStore } from "../chase/useChaseStore";
import { CHASE_CONTACT_RANGE, copyChaseBodyPose } from "../chase/chaseContacts";

const TAG_DISTANCE = 200;
const POTATO_CARS = 4;

type Shown = {
  remote: Remote;
  build: string;
  plate?: string;
  police: boolean;
  kind: CarId;
  body: RemoteBody;
  /** With more detail, for when it is near. */
  close: RemoteBody | null;
  rolled: [front: number, rear: number];
  steer: number;
  ghost: boolean;
};

/** A kind of car is there in "low" for everyone, and in "medium" for the nearest few. */
type Detail = "low" | "medium";
type Key = `${CarId} ${Detail}`;
const DETAILS = ["low", "medium"] as const;

function takeOff(body: RemoteBody | null) {
  body?.group.removeFromParent();
  body?.dispose();
}

function countBots() {
  if (typeof window === "undefined") return 0;
  const query = new URLSearchParams(window.location.search);
  return query.has("perf") ? Math.min(MAX_PLAYERS - 1, Math.max(0, Number(query.get("bots")) || 0)) : 0;
}

/** Friends' cars. They have no physics of their own, so they drive on while this player is in the menu. */
export function RemoteCars() {
  const status = useRoomStore(state => state.status);
  const [bots] = useState(countBots);
  const testing = bots > 0 && status === "solo";
  const computer = useTandemStore(({ partner }) => partner?.kind === "computer");
  if (!inRoom(status) && !testing && !computer) return null;
  return <Cars bots={testing ? bots : 0} />;
}

function instanced(geometry: InstancedMesh["geometry"], material: InstancedMesh["material"], count: number) {
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.count = 0;
  // The bounds of the instances change every frame.
  mesh.frustumCulled = false;
  return mesh;
}

function createBlobs(capacity: number) {
  const texture = blobTexture();
  const shadow = new MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = instanced(new PlaneGeometry(2.5, 5.2), shadow, capacity);
  mesh.renderOrder = 2;
  return {
    mesh,
    dispose() {
      mesh.dispose();
      mesh.geometry.dispose();
      shadow.dispose();
      texture.dispose();
    },
  };
}

/** The shared parts of one kind of car, and its wheels, which are drawn together. */
type Kind = { parts: RemoteParts; wheels: InstancedMesh[]; ghostWheels: InstancedMesh[] };

function createKind(scene: Object3D, id: CarId, capacity: number): Kind {
  const parts = createRemoteParts(scene, CARS[id]), most = capacity * 4;
  return {
    parts,
    wheels: parts.wheels.map(({ geometry, material }) => instanced(geometry, material, most)),
    ghostWheels: parts.wheels.map(({ geometry, ghost }) => instanced(geometry, ghost, most)),
  };
}

/** Loads one kind of car. Friends in the other kind do not wait for it. */
function KindOfCar({ id, detail, capacity, blobs, kinds, shown, warming, children }: {
  id: CarId; detail: Detail; capacity: number; children?: ReactNode; blobs: InstancedMesh; kinds: RefObject<Map<Key, Kind>>; shown: RefObject<Map<number, Shown>>; warming: RefObject<Map<Key, WarmCars>>;
}) {
  const [{ scene }] = useGLTF(CARS[id].files[detail]), key: Key = `${id} ${detail}`;
  const three = useThree(state => state.get);
  const { shadows } = useQuality();
  const kind = useMemo(() => createKind(scene, id, capacity), [scene, id, capacity]);

  const step = useDaylightStep();
  useEffect(() => {
    // The local car's live reflection belongs to another place, and its size follows the
    // graphics level, which would rebuild these shaders in the middle of a drive.
    const sky = borrowSky(three().gl, step);
    kind.parts.setEnvironment(sky.target.texture);
    return () => returnSky(sky);
  }, [kind, step, three]);

  useEffect(() => {
    const all = kinds.current, cars = shown.current;
    all.set(key, kind);
    return () => {
      all.delete(key);
      for (const [slot, car] of cars) if (car.kind === id) {
        takeOff(car.close);
        car.close = null;
        if (detail === "medium") continue;
        takeOff(car.body);
        cars.delete(slot);
      }
      for (const mesh of [...kind.wheels, ...kind.ghostWheels]) mesh.dispose();
      kind.parts.dispose();
    };
  }, [kind, id, detail, key, kinds, shown]);

  // Other shadows need other shaders.
  useEffect(() => {
    const { gl, camera, scene: world } = three(), all = warming.current;
    const warm = new WarmCars(kind.parts, kind.wheels, kind.ghostWheels, blobs, group => forPicture(gl, () => gl.compile(group, camera, world)));
    all.set(key, warm);
    return () => {
      all.delete(key);
      warm.dispose();
    };
  }, [kind, key, blobs, warming, three, shadows]);

  return <>{[...kind.wheels, ...kind.ghostWheels].map(mesh => <primitive key={mesh.uuid} object={mesh} dispose={null} />)}{children}</>;
}

const matrix = new Matrix4(), carMatrix = new Matrix4(), ONE = new Vector3(1, 1, 1);
const own = new Vector3(), ownTurn = new Quaternion(), up = new Vector3(), back = new Vector3(), side = new Vector3();
const ground = { point: new Vector3(), normal: new Vector3() };
const contactPose = newPose();

function Cars({ bots: botCount }: { bots: number }) {
  const quality = useQuality();
  const people = useRoomStore(state => state.players);
  const units = useChaseStore(state => state.units);
  const phase = useChaseStore(state => state.view?.phase);
  const chase = phase !== undefined;
  const capacity = (chase ? LAST_UNIT : MAX_PLAYERS) - 1;
  const players = useMemo(() => [...people, ...units.filter(({ slot }) => !trafficExtra(slot))], [people, units]);
  const root = useRef<Group>(null);
  const shown = useRef(new Map<number, Shown>());
  const tags = useRef(new Map<number, { place: Group | null; label: HTMLDivElement | null }>());
  const kinds = useRef(new Map<Key, Kind>());
  const warming = useRef(new Map<Key, WarmCars>());
  const close = useRef<ReadonlySet<number>>(new Set());
  const lastFrame = useRef(0);
  const blobShadows = useMemo(() => createBlobs(capacity), [capacity]);
  useEffect(() => () => blobShadows.dispose(), [blobShadows]);
  const headlights = useMemo(() => new FriendLights(highBeams), []);
  useEffect(() => () => headlights.dispose(), [headlights]);

  // Load the patrol model during the grid countdown, before the first wave is drawn.
  const driven = CAR_IDS.filter(id => id === "civic" && (phase === "countdown" || phase === "running") ||
    players.some(player => buildOf(player)?.car === id));
  // AI units use the low model even up close. Keep medium models for human drivers.
  const detailed = CAR_IDS.filter(id => people.some(player => buildOf(player)?.car === id));

  const bots = useMemo(() => (botCount ? new Bots(botCount) : null), [botCount]);
  useEffect(() => {
    if (!botCount) return;
    const list = botPlayers(botCount), now = performance.now();
    serverClock.reset();
    serverClock.addSample(now, now, now);
    for (const player of list) remotes.set(player.slot, { player, track: new RemoteTrack(), pose: newPose(), drawn: false });
    useRoomStore.setState({ players: list });
  }, [botCount]);

  useFrame(({ camera, scene }) => {
    const parent = root.current;
    if (!parent) return;
    for (const cars of warming.current.values()) cars.frame(parent);
    const now = frameStats.now, dt = Math.min(0.25, Math.max(0, (now - lastFrame.current) / 1000));
    lastFrame.current = now;
    bots?.step(now, localCar.state.routeDistance ?? 0, state => remotes.get(state.slot)?.track.push(state));
    listener.position.copy(camera.position);
    listener.rotation.copy(camera.quaternion);

    const body = carBody.current;
    if (body) { own.copy(body.translation()); ownTurn.copy(body.rotation()); }
    const { view, scene: bustScene } = useChaseStore.getState(), pursuit = view?.phase === "running";
    const serverNow = serverClock.now(now), cars = shown.current, near: [number, number][] = [];
    for (const [slot, remote] of remotes) {
      const { latest } = remote.track;
      // A new car has no drawn place yet, and starting far would show it late for seconds.
      const [x, , z] = remote.pose.position.lengthSq() || !latest ? remote.pose.position : latest.position;
      const distance = Math.hypot(x - own.x, z - own.z);
      const seen = remote.track.sample(serverNow, distance, dt, remote.pose, pursuit || inPackRace());
      const away = Math.hypot(remote.pose.position.x - own.x, remote.pose.position.z - own.z);
      remote.drawn = seen && shownAt(remote.drawn, away, quality.viewDistance);
      if (remote.drawn) near.push([slot, away]);
    }
    meetCars(serverNow);
    if (quality.vegetation === "potato" && near.length > POTATO_CARS) {
      const kept = nearest(near, POTATO_CARS);
      for (const [slot, distance] of near) if (!kept.has(slot) && (!pursuit || distance > CHASE_CONTACT_RANGE)) remotes.get(slot)!.drawn = false;
    }

    close.current = closeUp(close.current, chase ? near.filter(([slot]) => slot < FIRST_UNIT) : near);

    for (const [slot, car] of cars) {
      const remote = remotes.get(slot);
      if (remote === car.remote && remote.player.build === car.build && remote.player.plate === car.plate) continue;
      takeOff(car.close);
      takeOff(car.body);
      cars.delete(slot);
    }

    const counts = Object.fromEntries(CAR_IDS.flatMap(id => DETAILS.map(detail => [`${id} ${detail}`, { solid: 0, ghost: 0 }]))) as Record<Key, { solid: number; ghost: number }>;
    let built = false, blobs = 0;
    const density = fogDensity(scene);
    headlights.begin();
    for (const [slot, remote] of remotes) {
      if (trafficExtra(slot)) continue;
      let car = cars.get(slot);
      // Merging a car takes some milliseconds, so one per frame.
      const build = !car && remote.drawn && !built ? buildOf(remote.player) : null, ready = build && kinds.current.get(`${build.car} low`);
      if (build && ready) {
        built = true;
        car = { remote, build: remote.player.build, plate: remote.player.plate, police: isPolice(build), kind: build.car, body: buildRemoteBody(ready.parts, build), close: null, rolled: [0, 0], steer: remote.track.latest?.steer ?? 0, ghost: false };
        cars.set(slot, car);
        parent.add(car.body.group);
      }
      const tag = tags.current.get(slot), state = remote.track.latest;
      const solid = pursuit && copyChaseBodyPose(slot, contactPose.position, contactPose.rotation);
      const pose = solid ? contactPose : remote.pose;
      if (solid) {
        contactPose.velocity.copy(remote.pose.velocity);
        contactPose.spin.copy(remote.pose.spin);
      }
      const tagged = remote.drawn && pose.position.distanceTo(camera.position) < TAG_DISTANCE;
      // Others have to see an open Payung before they throw something.
      const payung = tagged && slotShielded(slot, packNow());
      if (tag?.place) tag.place.position.copy(pose.position).y += tagged && slotTopped(slot, packNow()) ? 0.9 : 0;
      if (tag?.label) {
        tag.label.style.display = tagged ? "" : "none";
        tag.label.dataset.payung = String(payung);
        tag.label.toggleAttribute("data-car-present", Boolean(car));
        tag.label.dataset.paused = String(state?.status === "paused");
        tag.label.dataset.horn = String(state?.status === "driving" && state.horn);
      }
      if (!car) continue;
      // Built while it is still far, so that the picture does not stop when it comes alongside.
      const finer = slot < FIRST_UNIT && !car.close && remote.drawn && !built ? kinds.current.get(`${car.kind} medium`) : null, fine = finer && buildOf(remote.player);
      if (finer && fine) {
        built = true;
        car.close = buildRemoteBody(finer.parts, fine);
        car.close.setGhost(car.ghost);
        parent.add(car.close.group);
      }
      const detail: Detail = car.close && close.current.has(slot) && warming.current.get(`${car.kind} medium`)?.done ? "medium" : "low";
      const key: Key = `${car.kind} ${detail}`, body = detail === "medium" ? car.close! : car.body;
      const visible = remote.drawn && !bustScene?.capture.patrol.some(patrol => patrol.slot === slot);
      car.body.group.visible = visible && body === car.body;
      if (car.close) car.close.group.visible = visible && body === car.close;
      if (!visible || !state) continue;

      const { group } = body, kind = kinds.current.get(key)!, model = CARS[car.kind], { spec } = model;
      group.position.copy(pose.position);
      group.quaternion.copy(pose.rotation);
      body.setLamps(state.braking, state.reversing, daylight.night > 0.3, lightsOf(state));
      if (car.police) {
        body.setBeacons(state.siren, performance.now() / 1000, calmBeacons());
        addBeacon(pose.position, pose.rotation, model, state.siren);
      }
      if (daylight.night > 0) addTail(pose.position, pose.rotation, model.middle - 2.1, 0.32, state.braking ? 1.8 : state.lightsOff ? 0 : 0.8);
      const ghost = ghosted(car.ghost, pose.position, own, ownTurn, camera.position, solid || solidCar(slot), isPartner(slot));
      if (ghost !== car.ghost) {
        car.ghost = ghost;
        car.body.setGhost(ghost);
        car.close?.setGhost(ghost);
      }
      headlights.add(pose, model, lightsOf(state), daylight.night, state.status === "paused" || state.contacts !== 0, ghost ? 0.35 : 1, camera, density);

      const forward = pose.velocity.dot(back.set(0, 0, 1).applyQuaternion(pose.rotation));
      car.rolled[0] = (car.rolled[0] + (forward / spec.radius) * dt) % (Math.PI * 2);
      const ai = slot >= FIRST_UNIT;
      car.steer += (state.steer - car.steer) * (ai ? 1 - Math.exp(-dt * 16) : 1);
      const turning = ai ? forward / spec.radius : pose.velocity.lengthSq() > 0 || state.throttle > 0 ? state.rearOmega : 0;
      car.rolled[1] = (car.rolled[1] + turning * dt) % (Math.PI * 2);
      carMatrix.compose(pose.position, pose.rotation, ONE);
      const target = ghost ? kind.ghostWheels : kind.wheels;
      for (let i = 0; i < 4; i++) {
        wheelMatrix(model, i, car.steer, car.rolled[i < 2 ? 0 : 1], matrix).premultiply(carMatrix);
        const at = counts[key][ghost ? "ghost" : "solid"]++;
        for (const mesh of target) mesh.setMatrixAt(at, matrix);
      }

      if (quality.shadows === "off") continue;
      up.set(0, 1, 0).applyQuaternion(pose.rotation);
      if (placeBlob(ground, pose.position, up, state.status === "paused" || state.contacts ? 4 : 0, pavementHeightAt, spec.cgHeight) < 0.3) continue;
      side.crossVectors(ground.normal, back.set(0, 0, 1).applyQuaternion(pose.rotation));
      if (side.lengthSq() < 0.01) continue;
      side.normalize();
      back.crossVectors(ground.normal, side);
      matrix.makeBasis(side, back, ground.normal).setPosition(ground.point.addScaledVector(ground.normal, 0.05).addScaledVector(back, -model.middle));
      blobShadows.mesh.setMatrixAt(blobs++, matrix);
    }
    const finish = (mesh: InstancedMesh, count: number) => {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    };
    for (const [key, { wheels, ghostWheels }] of kinds.current) {
      for (const mesh of wheels) finish(mesh, counts[key].solid);
      for (const mesh of ghostWheels) finish(mesh, counts[key].ghost);
    }
    finish(blobShadows.mesh, blobs);
    headlights.end();
    // After physics (-3), before the local wheels (-2.5) and the camera (-2).
  }, -2.6);

  return <>
    <group ref={root} dispose={null} />
    <primitive object={blobShadows.mesh} dispose={null} />
    <primitive object={headlights.glare} dispose={null} />
    <primitive object={headlights.pool} dispose={null} />
    {driven.map(id => <LoadBoundary key={id} files={CARS[id].files.low} retry={4000}>
      <Suspense fallback={null}><KindOfCar id={id} detail="low" capacity={capacity} blobs={blobShadows.mesh} kinds={kinds} shown={shown} warming={warming}>
        {/* Loaded after the other, which is enough to show everyone. */}
        {quality.vegetation !== "potato" && detailed.includes(id) && <LoadBoundary files={CARS[id].files.medium} retry={4000}>
          <Suspense fallback={null}><KindOfCar id={id} detail="medium" capacity={capacity} blobs={blobShadows.mesh} kinds={kinds} shown={shown} warming={warming} /></Suspense>
        </LoadBoundary>}
      </KindOfCar></Suspense>
    </LoadBoundary>)}
    {units.filter(({ slot }) => trafficExtra(slot)).map(({ slot }) => <TrafficExtra key={slot} slot={slot} />)}
    {players.filter(({ slot }) => slot < FIRST_UNIT).map(({ slot, ...player }) => <group key={slot} ref={place => {
      const tag = tags.current.get(slot) ?? { place: null, label: null };
      tags.current.set(slot, { ...tag, place });
    }}>
      {/* Below the HUD (10). The default would cover the menu. */}
      <Html position={[0, 1.4, 0]} center zIndexRange={[5, 0]} pointerEvents="none">
        <div ref={label => {
          const tag = tags.current.get(slot) ?? { place: null, label: null };
          tags.current.set(slot, { ...tag, label });
        }} className={styles.tag} style={{ display: "none" }} aria-hidden="true">
          {isComputer(slot) ? player.name : numberedName({ slot, ...player })}<span className={styles.paused}> paused</span><span className={styles.horn}> horn</span>
          <CarEmote slot={slot} />
        </div>
      </Html>
    </group>)}
  </>;
}
