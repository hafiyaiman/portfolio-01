import { create } from "zustand";

type CockpitState = {
  /** Of the cockpit of the car that is driven. */
  state: "away" | "loading" | "ready" | "failed";
  /** The camera sits in it. Looking back for a moment does not count as leaving. */
  inside: boolean;
};
export const useCockpitStore = create<CockpitState>(() => ({ state: "away", inside: false }));

/** Whether this very frame is seen from the driver's seat. OnboardCamera sets it, CockpitModel draws by it. */
export const seat = { taken: false };
