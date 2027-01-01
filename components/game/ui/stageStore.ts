import { create } from "zustand";
import type { CarClass } from "../garage/carClass.ts";
import type { RaceKind, Road } from "../multiplayer/raceMessages.ts";
import type { RaceRouteId } from "../multiplayer/raceRoutes.ts";

export type RaceWish = { kind: RaceKind; route: RaceRouteId; road: Road; cls?: CarClass | null };
type Stage = {
  /** Until the address has been read, nothing is shown. "start" is Home. */
  stage: "opening" | "start" | "drive";
  /** Drive off as soon as the room answers. Read once by the Friends screen. */
  joining: boolean;
  /** A run was left for Home and goes on from there. */
  waiting: boolean;
  /** A race to ask the room for as soon as the road and the car are there. */
  wish: RaceWish | null;
};
/** Apart from stage.ts, so that the connection can read it too. */
export const useStage = create<Stage>(() => ({ stage: "opening", joining: false, waiting: false, wish: null }));
