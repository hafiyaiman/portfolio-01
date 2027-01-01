import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CarId } from "../garage/catalog.ts";
import { hasCockpit } from "./cockpits.ts";

type CockpitFilesState = {
  /** The cars whose cockpit the player asked to download. Nothing of any other is fetched. */
  wanted: readonly CarId[];
  download: (car: CarId) => void;
};

/** Kept, so that one is asked only once for each car. The browser keeps the files themselves. */
export const useCockpitFiles = create<CockpitFilesState>()(persist(set => ({
  wanted: [],
  download: car => set(({ wanted }) => hasCockpit(car) && !wanted.includes(car) ? { wanted: [...wanted, car] } : {}),
}), {
  name: "genting-cockpits",
  partialize: ({ wanted }) => ({ wanted }),
  merge: (saved, now) => {
    const list = (saved as { wanted?: unknown } | undefined)?.wanted;
    return { ...now, wanted: Array.isArray(list) ? list.filter((car): car is CarId => typeof car === "string" && hasCockpit(car as CarId)) : [] };
  },
}));
