"use client";

import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { Group, Mesh, MeshStandardMaterial, type Object3D, type Texture } from "three";
import { localCar } from "../multiplayer/localCar";
import { lightsOf, type Lights } from "../multiplayer/protocol";
import { useGameStore } from "../stores/useGameStore";
import { LoadBoundary } from "./LoadBoundary";
import { VehicleLights } from "./VehicleLights";
import { mountsOf, staticLengthOf } from "../physics/vehicle";
import { carOf, type Car } from "../garage/cars";
import { OPTIONAL_PARTS, selectedParts, type Build } from "../garage/catalog";
import { useGarageStore } from "../garage/useGarageStore";
import { carEnvironment } from "../graphics/carEnvironment";
import { daylight } from "../graphics/nightLights";
import { finishCar } from "../graphics/carFinish";
import { pictureUniforms } from "../graphics/film";
import { wetCar } from "../graphics/wetCar";
import { useQuality } from "../graphics/useGraphicsStore";
import { beaconLight, calmBeacons, isBeacon, type Siren } from "./beacons";
import { HEAD_LIGHT, LAMP_LIGHT } from "./carFit";
import { dress } from "./livery";
import { numberPlates } from "./numberPlate";
import { carDetail, LAMP_ROLES, mergeCar, type CarDetail } from "./mergeCar";

type Wheels = MutableRefObject<(Group | null)[]>;
type Lamp = { material: MeshStandardMaterial; role: string };

// Three.js materials are mutable renderer resources, not React UI state.
function updateLampMaterials(
  lights: Lamp[],
  braking: boolean,
  gear: number,
  headlights: Lights = "low",
  siren: Siren = 0,
) {
  // A picture that is kept as light can show how much brighter than paint a lamp is.
  const bright = pictureUniforms.uAsLight.value ? 3.4 : 1;
  for (const { material, role } of lights) {
    if (role === "head") material.emissiveIntensity = HEAD_LIGHT[headlights];
    else if (role === "signal") material.emissiveIntensity = headlights === "off" ? LAMP_LIGHT.headOff : LAMP_LIGHT.signal;
    else if (role === "tail") material.emissiveIntensity = braking ? LAMP_LIGHT.braking * bright : LAMP_LIGHT.tail + (LAMP_LIGHT.tailAtNight * (bright > 1 ? 1.7 : 1) - LAMP_LIGHT.tail) * (headlights === "off" ? 0 : daylight.night);
    // The third brake light, high in the middle, is no tail light: it is dark until the driver brakes.
    else if (role === "brake") material.emissiveIntensity = braking ? LAMP_LIGHT.braking * bright : 0;
    else if (role === "reverse")
      material.emissiveIntensity = gear === -1 ? LAMP_LIGHT.reversing : 0;
    else if (isBeacon(role)) material.emissiveIntensity = beaconLight(role, siren, performance.now() / 1000, calmBeacons());
  }
}

function carAssemblies(scenes: Object3D[]) {
  const body = scenes[0].getObjectByName("Body");
  const wheel = scenes[0].getObjectByName("Wheel");
  if (!body || !wheel)
    throw new Error(
      "The car model is missing the assembled body or wheel prototype.",
    );
  return { body, wheel, alternatives: scenes.slice(1) };
}

function CarAssembly({
  car: { spec, bodyScale, wheelScale, beam },
  body,
  wheelObjects,
  wheels,
  parked = false,
}: {
  car: Car;
  body: Object3D;
  wheelObjects: Object3D[];
  wheels: Wheels;
  parked?: boolean;
}) {
  const mounts = mountsOf(spec);
  return (
    <group dispose={null}>
      <primitive
        key={body.uuid}
        object={body}
        position={[0, -spec.cgHeight, 0]}
        scale={bodyScale}
      />
      {!parked && <VehicleLights height={beam.y - spec.cgHeight} front={beam.z} />}
      {wheelObjects.map((wheel, index) => (
        <group
          key={index}
          ref={(node) => {
            wheels.current[index] = node;
          }}
          position={[
            mounts[index][0],
            spec.mountY - staticLengthOf(spec),
            mounts[index][2],
          ]}
        >
          <group>
            <primitive
              key={wheel.uuid}
              object={wheel}
              scale={wheelScale}
              rotation={[0, index % 2 ? 0 : Math.PI, 0]}
            />
          </group>
        </group>
      ))}
    </group>
  );
}

/** The complete, unmerged car for the home and workshop previews. */
function GarageCar({ wheels, build, outdoors }: { wheels: Wheels; build: Build; outdoors: boolean }) {
  const car = carOf(build), files = useGLTF(car.files.full);
  const lights = useRef<Lamp[]>([]);
  // Clone transforms only: cached geometry/materials are shared safely across resets.
  const [parts] = useState(() => {
    const { body, wheel, alternatives } = carAssemblies(files.map(file => file.scene));
    const clone = body.clone(true);
    for (const scene of alternatives) clone.add(scene.clone(true));
    const lights: Lamp[] = [];
    const paints: MeshStandardMaterial[] = [];
    const initialSelection = selectedParts(build), materials = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    const wheels = Array.from({ length: 4 }, () => wheel.clone(true));
    const prepare = (node: Object3D) => {
      if (!(node instanceof Mesh)) return;
      if (OPTIONAL_PARTS.has(node.userData.sourcePart)) node.visible = initialSelection.has(node.userData.sourcePart);
      if (!(node.material instanceof MeshStandardMaterial)) return;
      const base = node.material, paint = base.name === car.paint, lamp = LAMP_ROLES.has(node.userData.role);
      if (!outdoors && !paint && !lamp) return;
      // Lamps can share an authored material across different roles.
      let material = lamp ? undefined : materials.get(base);
      if (!material) {
        material = base.clone();
        if (outdoors) wetCar(finishCar(material));
        if (paint) paints.push(material);
        if (lamp) lights.push({ material, role: node.userData.role });
        else materials.set(base, material);
      }
      node.material = material;
      if (outdoors) node.castShadow = !material.transparent;
    };
    clone.traverse(prepare);
    if (outdoors) for (const wheel of wheels) wheel.traverse(prepare);
    return {
      dress: dress(paints, car),
      body: clone,
      lights,
      paints,
      wheels,
      materials: [...materials.values(), ...lights.map(({ material }) => material)],
    };
  });
  useEffect(() => {
    lights.current = parts.lights;
    return () => {
      lights.current = [];
      parts.materials.forEach(material => material.dispose());
      parts.dress.dispose();
    };
  }, [parts]);
  useEffect(() => {
    const selected = selectedParts(build);
    parts.body.traverse(node => {
      if (node instanceof Mesh && OPTIONAL_PARTS.has(node.userData.sourcePart)) node.visible = selected.has(node.userData.sourcePart);
    });
    parts.paints.forEach(material => material.color.set(build.paint));
    parts.dress.wear(build);
    const plates = numberPlates(carOf(build), build, parts.paints[0]);
    if (!plates) return;
    plates.castShadow = outdoors;
    parts.body.add(plates);
    return () => { plates.removeFromParent(); plates.geometry.dispose(); };
  }, [build, parts, outdoors]);
  useEffect(() => {
    if (!outdoors) return;
    const reflect = () => setCarEnvironment(parts, carEnvironment.texture);
    reflect();
    carEnvironment.listeners.add(reflect);
    return () => { carEnvironment.listeners.delete(reflect); };
  }, [parts, outdoors]);
  useFrame(() => {
    const { braking, gear } = useGameStore.getState();
    if (outdoors) updateLampMaterials(lights.current, false, 0, "off");
    else updateLampMaterials(lights.current, braking, gear);
  });
  return <CarAssembly car={car} body={parts.body} wheelObjects={parts.wheels} wheels={wheels} parked={outdoors} />;
}

type DrivingCar = {
  key: string;
  body: Group;
  wheels: Group[];
  lights: Lamp[];
  meshes: Mesh[];
  materials: MeshStandardMaterial[];
  dispose: () => void;
};

// Built cars outlive the component, which remounts on every new game: rebuilding
// would merge the geometry and compile the car's shaders again. Only the shown
// car is kept once its replacement has been drawn.
const builtCars = new Map<string, DrivingCar>();
let lastDetail: CarDetail | null = null;

function drivingCar(detail: CarDetail, scenes: Object3D[], build: Build): DrivingCar {
  const key = `${detail} ${JSON.stringify(build)}`;
  const existing = builtCars.get(key);
  if (existing) return existing;
  const { body, wheel, alternatives } = carAssemblies(scenes);
  const root = new Group();
  for (const part of [body, ...alternatives]) root.add(part.clone(true));
  const selected = selectedParts(build), model = carOf(build);
  let paint: MeshStandardMaterial | undefined;
  root.traverse(node => { if (node instanceof Mesh && node.material.name === model.paint) paint = node.material; });
  const plates = paint && numberPlates(model, build, paint);
  if (plates) root.add(plates);
  const merged = [mergeCar(root, selected), mergeCar(wheel, selected)];
  plates?.geometry.dispose();
  const meshes = merged.flatMap(({ group }) => group.children as Mesh[]);
  const lights: Lamp[] = [];
  // Cached source materials are shared with the garage, so the car changes its own copies.
  const materials = meshes.map(mesh => {
    const material = (mesh.material as MeshStandardMaterial).clone();
    // Three.js would otherwise draw double-sided glass twice.
    material.forceSinglePass = true;
    wetCar(finishCar(material), mesh.parent === merged[1].group);
    if (material.name === carOf(build).paint) material.color.set(build.paint);
    if (mesh.userData.role) lights.push({ material, role: mesh.userData.role });
    mesh.material = material;
    return material;
  });
  const dressed = dress(materials.filter(({ name }) => name === model.paint), model);
  dressed.wear(build);
  const wheels = Array.from({ length: 4 }, () => merged[1].group.clone(true));
  const car: DrivingCar = {
    key,
    body: merged[0].group,
    wheels,
    lights,
    materials,
    meshes: [...merged[0].group.children, ...wheels.flatMap(group => group.children)] as Mesh[],
    dispose() {
      merged.forEach(part => part.dispose());
      materials.forEach(material => material.dispose());
      dressed.dispose();
    },
  };
  builtCars.set(key, car);
  return car;
}

function disposeOtherCars(shown: DrivingCar) {
  for (const [key, car] of builtCars) if (car !== shown) {
    car.dispose();
    builtCars.delete(key);
  }
}

// Glass and lamp covers would cast solid shadows, so only opaque parts do.
function setCarShadows(car: DrivingCar, cast: boolean) {
  for (const mesh of car.meshes) mesh.castShadow = cast && !(mesh.material as MeshStandardMaterial).transparent;
}

function setCarEnvironment(car: Pick<DrivingCar, "materials">, texture: Texture | null) {
  for (const material of car.materials) {
    if (material.envMap === texture) continue;
    material.envMap = texture;
    material.needsUpdate = true;
  }
}

function MergedCar({ detail, build, wheels }: { detail: CarDetail; build: Build; wheels: Wheels }) {
  const files = useGLTF(carOf(build).files[detail]);
  const car = useMemo(() => drivingCar(detail, files.map(file => file.scene), build), [detail, files, build]);
  const shadows = useQuality().shadows;
  const invalidate = useThree(state => state.invalidate);
  const drawn = useRef<DrivingCar | null>(null);

  useLayoutEffect(() => {
    setCarShadows(car, shadows === "medium" || shadows === "high" || shadows === "ultra");
    invalidate();
  }, [car, shadows, invalidate]);

  useLayoutEffect(() => {
    const apply = () => {
      setCarEnvironment(car, carEnvironment.texture);
      invalidate();
    };
    apply();
    carEnvironment.listeners.add(apply);
    return () => { carEnvironment.listeners.delete(apply); };
  }, [car, invalidate]);

  useFrame(() => {
    const { gear } = useGameStore.getState();
    updateLampMaterials(car.lights, localCar.state.braking, gear, lightsOf(localCar.state), localCar.state.siren);
    // The previous car keeps its shaders alive until this one has used them.
    if (drawn.current === car) disposeOtherCars(car);
    drawn.current = car;
  });
  return <CarAssembly car={carOf(build)} body={car.body} wheelObjects={car.wheels} wheels={wheels} />;
}

function LoadDetail({ files, detail, onReady }: { files: string[]; detail: CarDetail; onReady: (detail: CarDetail) => void }) {
  useGLTF(files);
  useEffect(() => { onReady(detail); }, [detail, onReady]);
  return null;
}

function DrivenCar({ wheels }: { wheels: Wheels }) {
  const build = useGarageStore(state => state.build);
  const detail = carDetail(useQuality().vegetation), files = carOf(build).files[detail];
  // After a new game, start from the car already in memory rather than suspending the scene.
  const [shown, setShown] = useState(() => lastDetail ?? detail);
  useEffect(() => { lastDetail = shown; }, [shown]);
  return (
    <>
      <LoadBoundary key={`${build.car} ${shown}`} files={carOf(build).files[shown]} retry={4000}>
        <MergedCar detail={shown} build={build} wheels={wheels} />
      </LoadBoundary>
      {/* A failed download keeps the current car; the next quality change tries again. */}
      {detail !== shown && (
        <LoadBoundary key={detail} files={files}>
          <Suspense fallback={null}>
            <LoadDetail files={files} detail={detail} onReady={setShown} />
          </Suspense>
        </LoadBoundary>
      )}
    </>
  );
}

/** Pass build to preview it on the full car, as the garage does; otherwise the saved build is drawn at the graphics detail level. */
export function CarModel({ wheels, build, outdoors = false }: { wheels: Wheels; build?: Build; outdoors?: boolean }) {
  return build ? <GarageCar key={build.car} wheels={wheels} build={build} outdoors={outdoors} /> : <DrivenCar wheels={wheels} />;
}
