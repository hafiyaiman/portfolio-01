"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Canvas, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { Box3, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from "three";
import { CARS } from "./cars";
import { StudioLight } from "./CarStage";
import { CATALOG, DEFAULT_BUILD, OPTIONAL_PARTS, selectedParts, type Build, type CarId, type Category } from "./catalog";

const CarStage = dynamic(() => import("./CarStage"), { ssr: false });

/** scripts/build-car-pictures.mjs waits for this. */
const shown = () => { document.documentElement.dataset.shown = ""; };

const Nothing = ({ children }: { children: ReactNode }) => <div style={{ position: "fixed", inset: 0, zIndex: 9999 }}>
  <style>{"html, body { background: transparent !important; } body > :not(:has(canvas)) { display: none !important; }"}</style>
  {children}
</div>;

/** A car as a new player gets it, with nothing behind it. */
export default function CarPicture({ car }: { car: CarId }) {
  // Without a livery, apart from the Satria, whose own one it wears in place of none.
  const [build, setBuild] = useState<Build>(() => ({ ...DEFAULT_BUILD, car, livery: car === "satria" ? "rally" : "normal" }));
  // The stage only draws when something changes, and a livery arrives after its car.
  useEffect(() => {
    const timer = setInterval(() => setBuild(now => ({ ...now })), 400);
    return () => clearInterval(timer);
  }, []);
  return <Nothing><CarStage build={build} onShown={shown} /></Nothing>;
}

/** Where each part is seen from. The car looks along z. */
const FROM: Record<Category, [x: number, y: number, z: number]> = {
  front: [-0.5, 0.3, 1], rear: [-0.5, 0.3, -1], bonnet: [-0.45, 0.8, 1], skirts: [-1, 0.45, 0.6], spoiler: [-0.55, 0.4, -1],
  trunk: [-0.5, 0.5, -1], fenders: [-0.9, 0.35, 0.8], widebody: [-0.9, 0.4, -0.8],
};

function Part({ category, option }: { category: Category; option: number }) {
  const car = CARS.s15, files = useGLTF(car.files.full);
  const { camera, size, invalidate } = useThree();
  const { root, box } = useMemo(() => {
    const own = new Set<number>(CATALOG[category].options[option].parts), root = new Group();
    // What is open to the air is seen in the car, within the edges of the part that is gone.
    const open = own.size === 0, frame = open ? new Set<number>(CATALOG[category].options[0].parts) : own;
    const fitted = selectedParts({ ...DEFAULT_BUILD, parts: { ...DEFAULT_BUILD.parts, [category]: option } });
    files.forEach(({ scene }, index) => root.add((index ? scene : scene.getObjectByName("Body")!).clone(true)));
    root.scale.set(...car.bodyScale);
    root.updateMatrixWorld(true);
    const box = new Box3();
    root.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const part = node.userData.sourcePart;
      const place = new Box3().setFromObject(node, true);
      // Of a pair the near one is enough.
      const near = (category !== "skirts" && category !== "fenders") || place.min.x + place.max.x < 0;
      if (frame.has(part) && near) box.union(place);
      node.visible = open ? !OPTIONAL_PARTS.has(part) || fitted.has(part) : own.has(part) && near;
      if (node.material instanceof MeshStandardMaterial && node.material.name === car.paint) {
        node.material = node.material.clone();
        node.material.color.set(DEFAULT_BUILD.paint);
      }
    });
    return { root, box };
  }, [files, car, category, option]);
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const middle = box.getCenter(new Vector3()), way = new Vector3(...FROM[category]).normalize();
    const corners = Array.from({ length: 8 }, (_, i) => new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    // Back until the whole part is in the picture.
    for (let away = 0.5; away < 30; away *= 1.03) {
      camera.position.copy(middle).addScaledVector(way, away);
      camera.lookAt(middle);
      camera.updateMatrixWorld();
      if (corners.every(corner => { const { x, y, z } = corner.clone().project(camera); return Math.abs(x) < 0.94 && Math.abs(y) < 0.94 && z < 1; })) break;
    }
    invalidate();
    shown();
  }, [camera, size, box, category, invalidate]);
  return <primitive object={root} />;
}

/** One body part of the Silvia, with nothing behind it. */
export function PartPicture({ category, option }: { category: Category; option: number }) {
  return <Nothing>
    <Canvas frameloop="always" gl={{ antialias: true, alpha: true }} camera={{ fov: 26, near: 0.05 }}>
      <StudioLight />
      <Suspense fallback={null}><Part category={category} option={option} /></Suspense>
    </Canvas>
  </Nothing>;
}
