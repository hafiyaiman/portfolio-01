"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, CanvasTexture, InstancedMesh, Matrix4, Vector3 } from "three";
import { keepSeen } from "../graphics/film";
import { useQuality } from "../graphics/useGraphicsStore";
import { roofSurface } from "../environment/roofStrip";
import { localCar } from "../multiplayer/localCar";
import { useGameStore } from "../stores/useGameStore";
import { tandem } from "../tandem/tandemControl";

const MOST = 90, GRAVITY = 9.8;
type Spark = { life: number; long: number; at: Vector3; speed: Vector3 };

/** A hot head with a tail that cools down. */
export function sparkTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128; canvas.height = 32;
  const draw = canvas.getContext("2d")!, tail = draw.createLinearGradient(0, 0, 128, 0);
  tail.addColorStop(0, "rgba(120,30,4,0)"); tail.addColorStop(0.45, "rgba(255,110,20,0.55)"); tail.addColorStop(0.85, "rgba(255,205,110,1)"); tail.addColorStop(1, "rgba(255,255,240,0.9)");
  draw.fillStyle = tail;
  draw.beginPath(); draw.moveTo(0, 16); draw.quadraticCurveTo(80, 6, 118, 5); draw.ellipse(118, 16, 9, 11, 0, -Math.PI / 2, Math.PI / 2); draw.quadraticCurveTo(80, 26, 0, 16); draw.fill();
  return new CanvasTexture(canvas);
}

const matrix = new Matrix4(), along = new Vector3(), across = new Vector3(), view = new Vector3();

/** Throws one from where the doors meet, along with the car. */
function throwSpark(spark: Spark, { x, z }: { x: number; z: number }, vx: number, vz: number) {
  spark.long = spark.life = 0.25 + Math.random() * 0.45;
  spark.at.set(x + (Math.random() - 0.5) * 0.7, roofSurface(x, z) + 0.45 + Math.random() * 0.35, z + (Math.random() - 0.5) * 0.7);
  spark.speed.set(vx * (0.35 + Math.random() * 0.4) + (Math.random() - 0.5) * 4, 0.6 + Math.random() * 2.8, vz * (0.35 + Math.random() * 0.4) + (Math.random() - 0.5) * 4);
}
/** False once it has burnt out. */
function flies(spark: Spark, dt: number): boolean {
  if (spark.life <= 0) return false;
  spark.life -= dt;
  spark.speed.y -= GRAVITY * dt;
  spark.at.addScaledVector(spark.speed, dt);
  const floor = roofSurface(spark.at.x, spark.at.z) + 0.03;
  if (spark.at.y < floor) { spark.at.y = floor; spark.speed.y *= -0.35; }
  return spark.life > 0;
}

/** Sparks where the doors of a tandem pair touch. */
export function ContactSparks() {
  const mesh = useRef<InstancedMesh>(null), texture = useMemo(() => sparkTexture(), []), few = useQuality().effects === "low";
  const sparks = useRef<Spark[]>([]), next = useRef(0), touched = useRef(0), due = useRef(0);
  useEffect(() => {
    sparks.current = Array.from({ length: MOST }, () => ({ life: 0, long: 1, at: new Vector3(), speed: new Vector3() }));
    touched.current = tandem.nudge.touches;
    return () => texture.dispose();
  }, [texture]);
  useFrame(({ camera }, delta) => {
    const drawn = mesh.current, all = sparks.current;
    if (!drawn || !all.length) return;
    const dt = useGameStore.getState().paused ? 0 : Math.min(delta, 0.05), { nudge } = tandem, [vx, , vz] = localCar.state.velocity;
    // A shower at the first touch, then a few as long as the doors rub.
    let more = 0;
    if (nudge.touches !== touched.current) { touched.current = nudge.touches; more = 14 + Math.round(16 * nudge.strength); }
    else if (nudge.touching && Math.hypot(vx, vz) > 4) { due.current += dt * 45; more = Math.floor(due.current); due.current -= more; }
    if (few) more = Math.ceil(more / 3);
    for (let i = 0; i < more; i++) throwSpark(all[next.current++ % MOST], nudge.point, vx, vz);
    let shown = 0;
    for (const spark of all) {
      if (!flies(spark, dt)) continue;
      const left = spark.life / spark.long, speed = spark.speed.length();
      along.copy(spark.speed).divideScalar(speed || 1);
      across.crossVectors(view.copy(camera.position).sub(spark.at), along).normalize();
      view.crossVectors(along, across);
      matrix.makeBasis(along.multiplyScalar((0.12 + speed * 0.045) * left), across.multiplyScalar(0.055 * Math.sqrt(left)), view).setPosition(spark.at);
      drawn.setMatrixAt(shown++, matrix);
    }
    drawn.count = shown;
    drawn.visible = shown > 0;
    if (shown) drawn.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, MOST]} count={0} frustumCulled={false} renderOrder={3}>
    <planeGeometry args={[1, 1]} />
    <meshBasicMaterial map={texture} transparent depthWrite={false} blending={AdditiveBlending} side={2} toneMapped={false} onBeforeCompile={keepSeen} />
  </instancedMesh>;
}
