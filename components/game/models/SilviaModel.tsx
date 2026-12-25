"use client";

import {
  Component,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { Group, Mesh, MeshStandardMaterial, type Object3D, type Texture } from "three";
import { useGameStore } from "../stores/useGameStore";
import { VehicleLights } from "./VehicleLights";
import { S15, S15_WHEELS, S15_STATIC_LENGTH } from "../physics/s15Physics";
import { CUSTOM_PARTS, selectedParts, type Build } from "../garage/catalog";
import { useGarageStore } from "../garage/useGarageStore";
import { carEnvironment } from "../graphics/carEnvironment";
import { useQuality } from "../graphics/useGraphicsStore";
import { carDetail, LAMP_ROLES, mergeCar, type CarDetail } from "./mergeCar";

// Medium and low files already contain the alternate garage panels.
const CAR_FILES: Record<CarDetail, string[]> = {
  full: [
    "/models/silvia-s15.glb?v=headlights-cover-v3",
    "/models/silvia-customization.glb?v=3-fenders-widebody",
  ],
  medium: ["/models/silvia-drive-medium.glb?v=1"],
  low: ["/models/silvia-drive-low.glb?v=1"],
};
const PAINT = "Silvia pearl silver";

type Wheels = MutableRefObject<(Group | null)[]>;
type Lamp = { material: MeshStandardMaterial; role: string };

// Three.js materials are mutable renderer resources, not React UI state.
function updateLampMaterials(
  lights: Lamp[],
  braking: boolean,
  gear: number,
) {
  for (const { material, role } of lights) {
    if (role === "head") material.emissiveIntensity = 4.8;
    else if (role === "head_small") material.emissiveIntensity = 4.2;
    else if (role === "signal") material.emissiveIntensity = 3.2;
    else if (role === "tail") material.emissiveIntensity = braking ? 4 : 0.9;
    else if (role === "reverse")
      material.emissiveIntensity = gear === -1 ? 3.5 : 0;
  }
}

function carAssemblies(scenes: Object3D[]) {
  const body = scenes[0].getObjectByName("Body");
  const wheel = scenes[0].getObjectByName("Wheel");
  if (!body || !wheel)
    throw new Error(
      "Silvia asset is missing the assembled body or wheel prototype.",
    );
  return { body, wheel, alternatives: scenes.slice(1) };
}

function CarAssembly({
  body,
  wheelObjects,
  wheels,
}: {
  body: Object3D;
  wheelObjects: Object3D[];
  wheels: Wheels;
}) {
  return (
    <group dispose={null}>
      <primitive
        key={body.uuid}
        object={body}
        position={[0, -S15.cgHeight, 0]}
        scale={[1.695 / 1.8295, 1.285 / 1.3026, 4.445 / 4.425326]}
      />
      <group position={[0, 0.943 - S15.cgHeight, 0]}>
        <VehicleLights />
      </group>
      {wheelObjects.map((wheel, index) => (
        <group
          key={index}
          ref={(node) => {
            wheels.current[index] = node;
          }}
          position={[
            S15_WHEELS[index][0],
            S15.mountY - S15_STATIC_LENGTH,
            S15_WHEELS[index][2],
          ]}
        >
          <group>
            <primitive
              key={wheel.uuid}
              object={wheel}
              scale={[
                0.205 / 0.24615,
                S15.radius / 0.323445,
                S15.radius / 0.323445,
              ]}
              rotation={[0, index % 2 ? 0 : Math.PI, 0]}
            />
          </group>
        </group>
      ))}
    </group>
  );
}

/** The complete, unmerged car. Its renderer is separate from the game's, so it does not use carEnvironment. */
function GarageCar({ wheels, build }: { wheels: Wheels; build: Build }) {
  const files = useGLTF(CAR_FILES.full);
  const lights = useRef<Lamp[]>([]);
  // Clone transforms only: cached geometry/materials are shared safely across resets.
  const [parts] = useState(() => {
    const { body, wheel, alternatives } = carAssemblies(files.map(file => file.scene));
    const clone = body.clone(true);
    clone.add(...alternatives.map(scene => scene.clone(true)));
    const lights: Lamp[] = [];
    const paints: MeshStandardMaterial[] = [];
    const initialSelection = selectedParts(build);
    clone.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      if (CUSTOM_PARTS.has(node.userData.sourcePart)) node.visible = initialSelection.has(node.userData.sourcePart);
      if (!(node.material instanceof MeshStandardMaterial)) return;
      if (node.material.name === PAINT) {
        node.material = node.material.clone();
        paints.push(node.material);
      } else if (LAMP_ROLES.has(node.userData.role)) {
        node.material = node.material.clone();
        lights.push({ material: node.material, role: node.userData.role });
      }
    });
    return {
      body: clone,
      lights,
      paints,
      wheels: Array.from({ length: 4 }, () => wheel.clone(true)),
    };
  });
  useEffect(() => {
    lights.current = parts.lights;
    return () => {
      lights.current = [];
      parts.lights.forEach(({ material }) => material.dispose());
      parts.paints.forEach(material => material.dispose());
    };
  }, [parts]);
  useEffect(() => {
    const selected = selectedParts(build);
    parts.body.traverse(node => {
      if (node instanceof Mesh && CUSTOM_PARTS.has(node.userData.sourcePart)) node.visible = selected.has(node.userData.sourcePart);
    });
    parts.paints.forEach(material => material.color.set(build.paint));
  }, [build, parts]);
  useFrame(() => {
    const { braking, gear } = useGameStore.getState();
    updateLampMaterials(lights.current, braking, gear);
  });
  return <CarAssembly body={parts.body} wheelObjects={parts.wheels} wheels={wheels} />;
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
  root.add(body.clone(true), ...alternatives.map(scene => scene.clone(true)));
  const selected = selectedParts(build);
  const merged = [mergeCar(root, selected), mergeCar(wheel, selected)];
  const meshes = merged.flatMap(({ group }) => group.children as Mesh[]);
  const lights: Lamp[] = [];
  // Cached source materials are shared with the garage, so the car changes its own copies.
  const materials = meshes.map(mesh => {
    const material = (mesh.material as MeshStandardMaterial).clone();
    // Three.js would otherwise draw double-sided glass twice.
    material.forceSinglePass = true;
    if (material.name === PAINT) material.color.set(build.paint);
    if (mesh.userData.role) lights.push({ material, role: mesh.userData.role });
    mesh.material = material;
    return material;
  });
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

function setCarEnvironment(car: DrivingCar, texture: Texture | null) {
  for (const material of car.materials) material.envMap = texture;
}

function MergedCar({ detail, build, wheels }: { detail: CarDetail; build: Build; wheels: Wheels }) {
  const files = useGLTF(CAR_FILES[detail]);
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
    const { braking, gear } = useGameStore.getState();
    updateLampMaterials(car.lights, braking, gear);
    // The previous car keeps its shaders alive until this one has used them.
    if (drawn.current === car) disposeOtherCars(car);
    drawn.current = car;
  });
  return <CarAssembly body={car.body} wheelObjects={car.wheels} wheels={wheels} />;
}

function LoadDetail({ detail, onReady }: { detail: CarDetail; onReady: (detail: CarDetail) => void }) {
  useGLTF(CAR_FILES[detail]);
  useEffect(() => { onReady(detail); }, [detail, onReady]);
  return null;
}

/** A failed download keeps the current car; the next quality change tries again. */
class LoadBoundary extends Component<{ detail: CarDetail; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    useGLTF.clear(CAR_FILES[this.props.detail]);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function DrivenCar({ wheels }: { wheels: Wheels }) {
  const build = useGarageStore(state => state.build);
  const detail = carDetail(useQuality().vegetation);
  // After a new game, start from the car already in memory rather than suspending the scene.
  const [shown, setShown] = useState(() => lastDetail ?? detail);
  useEffect(() => { lastDetail = shown; }, [shown]);
  return (
    <>
      <MergedCar detail={shown} build={build} wheels={wheels} />
      {detail !== shown && (
        <LoadBoundary key={detail} detail={detail}>
          <Suspense fallback={null}>
            <LoadDetail detail={detail} onReady={setShown} />
          </Suspense>
        </LoadBoundary>
      )}
    </>
  );
}

/** Pass build to preview it on the full car, as the garage does; otherwise the saved build is drawn at the graphics detail level. */
export function SilviaModel({ wheels, build }: { wheels: Wheels; build?: Build }) {
  return build ? <GarageCar wheels={wheels} build={build} /> : <DrivenCar wheels={wheels} />;
}
