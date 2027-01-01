import { encodeBuild } from "../garage/buildCode.ts";
import { DEFAULT_BUILD, PAINTS, type CarId } from "../garage/catalog.ts";
import { FIRST_UNIT, LAST_UNIT, POLICE_UNITS } from "./chaseMessages.ts";
import type { Player } from "../multiplayer/protocol.ts";

const traffic: CarId[] = ["myvi", "axia", "saga", "s70", "myvi", "x50", "saga", "axia", "axia", "axia"];
export const policeBuild = { ...DEFAULT_BUILD, car: "civic", livery: "polis", plate: "POLIS" } as const;
export const policeCode = encodeBuild(policeBuild);
export const unitCar = (slot: number): CarId => slot < FIRST_UNIT + POLICE_UNITS ? "civic" : traffic[slot - FIRST_UNIT - POLICE_UNITS];
export const bezza = (slot: number) => slot === FIRST_UNIT + POLICE_UNITS + 6;
export const BEZZA_MASS = 930, MOTORCYCLE_MASS = 225;
export const trafficExtra = (slot: number) => motorcycle(slot) || bezza(slot);
export const motorcycle = (slot: number) => slot >= LAST_UNIT - 2 && slot < LAST_UNIT;
export const unitPlayer = (slot: number): Player => {
  const car = unitCar(slot), police = slot < FIRST_UNIT + POLICE_UNITS;
  return {
    slot,
    name: police ? "Polis" : motorcycle(slot) ? "Motorcycle" : bezza(slot) ? "Bezza" : "Traffic",
    build: police ? policeCode : encodeBuild({ ...DEFAULT_BUILD, car, paint: PAINTS[slot % PAINTS.length].color }),
  };
};
