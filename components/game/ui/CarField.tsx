"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { CAR_IDS, CARS, setupOf } from "../garage/cars";
import { saveBuild } from "../garage/changeCar";
import { useGarageStore } from "../garage/useGarageStore";
import menu from "./menu.module.css";
import styles from "./StartScreen.module.css";

/** The car that will be driven, and the two buttons that change it. `className` gives it its place. */
export function CarField({ className = "" }: { className?: string }) {
  const { build } = useGarageStore();
  const at = CAR_IDS.indexOf(build.car), { maker, name, engine } = CARS[build.car];
  const turn = (by: number) => saveBuild({ ...build, car: CAR_IDS[(at + by + CAR_IDS.length) % CAR_IDS.length] });
  return <fieldset className={`${styles.cars} ${className}`}>
    <legend className="sr-only">Your car</legend>
    <button type="button" data-item className={`${menu.button} ${styles.turn}`} aria-label="Previous car" onClick={() => turn(-1)}><ChevronLeft size={28} aria-hidden="true" /></button>
    <p className={`${menu.strip} ${styles.car}`} aria-live="polite" aria-atomic="true">
      <span>{maker} {name}</span> <small>{engine.name}, {setupOf(build).name}. Car {at + 1} of {CAR_IDS.length}</small>
    </p>
    <button type="button" data-item className={`${menu.button} ${styles.turn}`} aria-label="Next car" onClick={() => turn(1)}><ChevronRight size={28} aria-hidden="true" /></button>
  </fieldset>;
}
