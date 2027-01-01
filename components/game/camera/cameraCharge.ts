import { isDriftMode, isOnboard, type CameraMode } from "./cameraModes.ts";

/** Set by the drift camera while walls leave it no room. */
export const charge = { noRoom: false };

/** Whether a drift style holds the camera now, rather than the one that follows. */
export const driftInCharge = ({ mode, hunting, falling, spins, noRoom }: { mode: CameraMode; hunting: boolean; falling: boolean; spins: boolean; noRoom: boolean }) =>
  isDriftMode(mode) && !hunting && !falling && !spins && !noRoom;

/** Whether a camera that is fixed to the car holds the view. From in there a spin or a fall would only whirl, and in a hunt one must see who comes. */
export const onboardInCharge = ({ mode, hunting, falling, spins }: { mode: CameraMode; hunting: boolean; falling: boolean; spins: boolean }) =>
  isOnboard(mode) && !hunting && !falling && !spins;
