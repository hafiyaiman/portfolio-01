import { isDriftMode, type CameraMode } from "./cameraModes.ts";

/** Set by the drift camera while walls leave it no room. */
export const charge = { noRoom: false };

/** Whether a drift style holds the camera now, rather than the one that follows. */
export const driftInCharge = ({ mode, hunting, falling, spins, noRoom }: { mode: CameraMode; hunting: boolean; falling: boolean; spins: boolean; noRoom: boolean }) =>
  isDriftMode(mode) && !hunting && !falling && !spins && !noRoom;
