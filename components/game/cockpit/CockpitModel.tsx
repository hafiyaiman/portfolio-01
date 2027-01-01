"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Mesh, Vector3, type Group, type Material, type Object3D } from "three";
import { useCameraStore } from "../camera/useCameraStore";
import { underRoof } from "../environment/roofs";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { carEnvironment } from "../graphics/carEnvironment";
import { compileAhead, shadersReady } from "../graphics/compileAhead";
import { daylight } from "../graphics/nightLights";
import { wetUniforms } from "../graphics/wetRoad";
import { localCar } from "../multiplayer/localCar";
import { useRadioStore } from "../radio/useRadioStore";
import { useGameStore } from "../stores/useGameStore";
import { useQuality } from "../graphics/useGraphicsStore";
import { CockpitMirrors } from "./cockpitMirrors";
import { COCKPITS } from "./cockpits";
import { dressCockpit, type DressedCockpit } from "./dressCockpit";
import { loadCockpit } from "./loadCockpit";
import { useCockpitFiles } from "./useCockpitFiles";
import { seat, useCockpitStore } from "./useCockpitStore";

/** Of the car as seen from outside: the smoked glass, and the plain cabin that it hides. */
const OUTSIDE = /^(Smoked glass|Graphite trim)$| (dark glass|black trim)$/;
const showOutside = (car: Object3D | null | undefined, visible: boolean) => car?.traverse(node => {
  if (node instanceof Mesh && OUTSIDE.test((node.material as Material).name)) node.visible = visible;
});
/** How long the view waits for the shaders at most. */
const PATIENCE_MS = 4000;

/** The interior of the player's own car. It is fetched when Cockpit is chosen and the player has asked for the download, and drawn only from the driver's seat. `car` holds the car as seen from outside, in the same place. */
export function CockpitModel({ car: outside }: { car: RefObject<Group | null> }) {
  const build = useGarageStore(state => state.build), { id, spec, bodyScale, engine } = carOf(build), cockpit = COCKPITS[id];
  const asked = useCockpitFiles(state => state.wanted.includes(id)), wanted = useCameraStore(state => state.mode === "cockpit") && asked;
  const [model, setModel] = useState<DressedCockpit | null>(null);
  const hidden = useRef(false), place = useRef<Group>(null), mirrors = useRef<CockpitMirrors | null>(null), { effects } = useQuality();
  const get = useThree(state => state.get);

  useEffect(() => {
    if (!wanted || model) return;
    let here = true;
    useCockpitStore.setState({ state: "loading" });
    loadCockpit(cockpit.file).then(files => {
      if (here) setModel(dressCockpit(files, { ...cockpit, redline: engine.redline }));
    }).catch(() => {
      if (here) useCockpitStore.setState({ state: "failed" });
    });
    return () => {
      here = false;
      if (useCockpitStore.getState().state !== "ready") useCockpitStore.setState({ state: "away" });
    };
  }, [wanted, model, cockpit, engine.redline]);

  useEffect(() => {
    if (!model) return;
    const { gl, scene, camera, invalidate } = get(), car = outside.current, until = performance.now() + PATIENCE_MS;
    const reflect = () => {
      model.reflect(carEnvironment.texture);
      invalidate();
    };
    const tune = () => { const { station, signal } = useRadioStore.getState(); model.radio(station, signal); };
    // The group is scaled to the car, and the eye is counted without that.
    if (model.glass && place.current) mirrors.current = new CockpitMirrors(model.glass, place.current, new Vector3(...cockpit.eye));
    reflect();
    tune();
    carEnvironment.listeners.add(reflect);
    const untune = useRadioStore.subscribe(tune);
    // Shown before its shaders are built, it would stop the picture while one drives.
    compileAhead(gl, scene, camera);
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      if (!shadersReady(gl) && performance.now() < until) { timer = setTimeout(wait, 50); return; }
      useCockpitStore.setState({ state: "ready" });
      invalidate();
    };
    wait();
    return () => {
      clearTimeout(timer);
      carEnvironment.listeners.delete(reflect);
      untune();
      // The car's meshes outlive this component.
      showOutside(car, true);
      hidden.current = false;
      useCockpitStore.setState({ state: "away", inside: false });
      mirrors.current?.dispose();
      mirrors.current = null;
      model.dispose();
    };
  }, [model, get, outside, cockpit]);

  useFrame(({ camera: { position: { x, y, z } } }, dt) => {
    if (!model) return;
    const { taken } = seat;
    model.show(taken);
    // In every frame, because another detail of the car comes with other meshes.
    if (taken || hidden.current) showOutside(outside.current, !taken);
    hidden.current = taken;
    if (!taken) return;
    const { rpm, speed, boost, gear } = useGameStore.getState(), { steer, handbrake, highBeam, lightsOff } = localCar.state;
    model.update({ rpm, speed, boost, gear, steer, handbrake, highBeam, rain: underRoof(x, y, z) ? 0 : wetUniforms.uRain.value, lightsOff, dark: Math.max(daylight.night, daylight.gloom) }, dt);
    // After every camera.
  }, -0.8);

  // After the other cars, the air (-0.5) and the street lamps (-0.4), as the mirror of a hunt.
  useFrame(({ gl, scene, size, camera }, dt) => {
    if (seat.taken && place.current) mirrors.current?.draw(gl, scene, size, camera, place.current, dt, effects === "low" ? 0.5 : mirrors.current.panes.length);
  }, -0.3);

  return <group ref={place} position={[0, -spec.cgHeight, 0]}>{model && <group scale={bodyScale}><primitive object={model.root} dispose={null} /></group>}</group>;
}
