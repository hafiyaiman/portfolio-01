import { create } from "zustand";
import { persist } from "zustand/middleware";
import { isCar, type CarId } from "../garage/catalog.ts";

type CockpitFilesState = {
  /** The cars whose cockpit the player asked to download. Nothing of any other is fetched. */
  wanted: readonly CarId[];
  download: (car: CarId) => void;
};

/** Kept, so that one is asked only once for each car. The browser keeps the files themselves. */
export const useCockpitFiles = create<CockpitFilesState>()(persist(set => ({
  wanted: [],
  download: car => set(({ wanted }) => wanted.includes(car) ? {} : { wanted: [...wanted, car] }),
}), {
  name: "genting-cockpits",
  partialize: ({ wanted }) => ({ wanted }),
  merge: (saved, now) => {
    const list = (saved as { wanted?: unknown } | undefined)?.wanted;
    return { ...now, wanted: Array.isArray(list) ? list.filter(isCar) : [] };
  },
}));
