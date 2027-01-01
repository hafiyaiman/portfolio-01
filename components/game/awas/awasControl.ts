import { create } from "zustand";
import { carOf } from "../garage/cars.ts";
import { useGarageStore } from "../garage/useGarageStore.ts";
import { isHunting } from "../hunt/huntControl.ts";
import { activeRun } from "../race/raceRun.ts";
import { isRacing } from "../race/useRaceStore.ts";
import { inTandem } from "../tandem/tandemControl.ts";
import { gentingNow } from "../weather/useWeatherStore.ts";
import type { Caught } from "./awasRule.ts";
import { newSerial, type Saman } from "./samanText.ts";

/** The cameras sleep in every race and mode. Driving about with friends is free as well. */
export const mayCatch = () => !activeRun.current && !isRacing() && !inTandem() && !isHunting();

/** Counts the pictures taken. The flash and its sound go by it. */
export const flashes = { count: 0 };

type AwasState = {
  /** The last summons of this visit. */
  saman: Saman | null;
  /** Its finished picture. Null while it is being made, and "failed" when it cannot be. */
  picture: { blob: Blob; url: string } | "failed" | null;
};
export const useAwasStore = create<AwasState>(() => ({ saman: null, picture: null }));

const dropPicture = () => { const { picture } = useAwasStore.getState(); if (picture && picture !== "failed") URL.revokeObjectURL(picture.url); };

/** Writes a summons for a car that was caught at a place. */
export function writeSaman({ kmh, camera }: Caught, { x, z }: { x: number; z: number }): Saman {
  const { build } = useGarageStore.getState(), { maker, name } = carOf(build);
  const saman: Saman = { id: ++flashes.count, kmh, at: gentingNow(), x, z, metres: camera.shoot, serial: newSerial(), car: `${maker} ${name}`, plate: build.plate };
  dropPicture();
  useAwasStore.setState({ saman, picture: null });
  return saman;
}

/** The picture of a summons is ready. One that is no longer the last is thrown away. */
export function hangPicture({ id }: Saman, blob: Blob | null) {
  if (useAwasStore.getState().saman?.id !== id) return;
  useAwasStore.setState({ picture: blob ? { blob, url: URL.createObjectURL(blob) } : "failed" });
}
