"use client";
import { create } from "zustand";
import { rideOf, sameRide, type Ride } from "./carClass.ts";
import { DEFAULT_BUILD, validateBuild, type Build, type CarId, type SetupId } from "./catalog.ts";

/** A ride fitted for a race that has not begun, with the player's own car and the setup that the lent one had. */
export type Loan = { ride: Ride; car: CarId; setup: SetupId };
/** The build without what was lent. A car or setup that the player has fitted since stays, and so do paint, parts and plate. */
export function ownBuild(build: Build, loan: Loan | null): Build {
  if (!loan || build.setups[loan.ride.car] !== loan.ride.setup) return build;
  return { ...build, car: sameRide(rideOf(build), loan.ride) ? loan.car : build.car, setups: { ...build.setups, [loan.ride.car]: loan.setup } };
}

export const useGarageStore = create<{ open: boolean; build: Build; loan: Loan | null; setOpen: (open: boolean) => void; save: (build: Build) => void }>((set, get) => ({
  open: false, build: DEFAULT_BUILD, loan: null,
  setOpen: open => set({ open }),
  save: build => {
    const valid = validateBuild(build);
    set({ build: valid });
    try { localStorage.setItem("genting-s15-build-v1", JSON.stringify(ownBuild(valid, get().loan))); } catch { /* Session customization still works when storage is blocked. */ }
  },
}));
export function loadGarageBuild() {
  try { useGarageStore.setState({ loan: null, build: validateBuild(JSON.parse(localStorage.getItem("genting-s15-build-v1") || "null")) }); } catch { /* Keep the original build. */ }
}
