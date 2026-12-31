import { drivesLevelled, useRaceStore } from "../race/useRaceStore.ts";
import { useTransmissionSettings } from "../stores/useTransmissionSettings.ts";

/** Whether the player changes gear. In a pack race every car does it by itself, and the controller's buttons are needed for the pack and the handbrake. */
export const shiftsByHand = () => useTransmissionSettings.getState().manual && !drivesLevelled(useRaceStore.getState());

export function useShiftsByHand() {
  const manual = useTransmissionSettings(state => state.manual), levelled = useRaceStore(drivesLevelled);
  return manual && !levelled;
}
