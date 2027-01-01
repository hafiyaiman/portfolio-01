import { useGarageStore } from "../garage/useGarageStore.ts";
import { createRoom, joinRoom, sendChase } from "../multiplayer/connection.ts";
import { isRoomCode } from "../multiplayer/protocol.ts";
import { useRoomStore } from "../multiplayer/useRoomStore.ts";
import { carPlace } from "../physics/carBody.ts";
import { clearDrivingInput } from "../physics/useDrivingInput.ts";
import { leaveHunt, startHunt } from "../hunt/huntControl.ts";
import { askFriend, leaveTandem, meetComputer } from "../tandem/tandemControl.ts";
import type { Level } from "../tandem/levels.ts";
import type { Night } from "../hunt/nights.ts";
import { closeResult, leaveRace, startFitted } from "../race/raceControl.ts";
import { canStart, useRaceStore } from "../race/useRaceStore.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import type { StartPoint } from "../environment/route";
import { closeScreens, openScreen } from "./menuStore.ts";
import { useStage, type RaceWish } from "./stageStore.ts";
import { START_NAMES } from "./startNames.ts";
import { useChaseStore } from "../chase/useChaseStore.ts";

export { useStage };

/** `direct` skips the start screen: the menu asks about an invitation itself. */
export function openStage(direct: boolean) {
  closeScreens();
  useStage.setState({ stage: direct ? "drive" : "start", joining: false, waiting: false, wish: null });
}

function drive(paused: boolean, joining = false) {
  useGameStore.setState({ paused });
  useStage.setState({ stage: "drive", joining, waiting: false });
}

export const playSolo = () => drive(false);

/** Takes the road down and keeps the run and the room. */
export function goHome() {
  const pursuit = useChaseStore.getState().view;
  if (pursuit?.phase === "countdown" || pursuit?.phase === "running") sendChase({ t: "chase-forfeit", id: pursuit.id });
  clearDrivingInput();
  leaveHunt();
  leaveTandem();
  // Someone who joined and is not back in time would start from here.
  if (useRaceStore.getState().own !== null && !canStart()) leaveRace();
  closeResult();
  closeScreens();
  useGameStore.getState().park(carPlace.read());
  useStage.setState({ stage: "start", joining: false, waiting: true, wish: null });
}

/** From pause to the workshop. Leaving it without saving comes back to the menu. */
export function openWorkshop() {
  clearDrivingInput();
  leaveHunt();
  leaveTandem();
  closeResult();
  useGameStore.getState().park(carPlace.read());
  useGarageStore.getState().setOpen(true);
}

/** Back to the run that waits. */
export function continueDriving() {
  clearDrivingInput();
  closeScreens();
  useGameStore.getState().leaveWorkshop();
  drive(false);
}

/** From Home to the start line. A room's countdown does not wait for a slow phone, so there the others are asked by `grantWish`. */
export function driveToRace(wish: RaceWish) {
  leaveTandem();
  if (useRoomStore.getState().status === "joined") useStage.setState({ wish });
  else startFitted(wish.kind, wish.route, wish.road, wish.cls);
  drive(false);
}

/** From the Yellow Car screen to the hunt. False for a locked night, and in a room, because it is for one player. */
export function driveToHunt(night: Night): boolean {
  leaveTandem();
  if (!startHunt(night)) return false;
  closeScreens();
  drive(false);
  return true;
}

/** From the tandem screen to the roof, with a computer driver at once and with a friend once they say yes. */
export function driveToTandem(whom: { level: Level } | { slot: number }): boolean {
  if (!("level" in whom ? meetComputer(whom.level) : askFriend(whom.slot))) return false;
  closeScreens();
  drive(false);
  return true;
}

/** What the big button of Home does. */
export const homeLead = ({ waiting, startPoint }: { waiting: boolean; startPoint: StartPoint }) => waiting
  ? { title: "Continue driving", text: "Your place and score are kept." }
  : { title: "Drive", text: `Free drive from ${START_NAMES[startPoint]}.` };

/** Once the road and the car are there. A lost connection is waited for. If it cannot start otherwise, an invitation already says why. */
export function grantWish() {
  const { wish } = useStage.getState();
  if (!wish || useRoomStore.getState().status === "reconnecting") return;
  useStage.setState({ wish: null });
  // The car may have been changed meanwhile.
  startFitted(wish.kind, wish.route, wish.road, wish.cls);
}

/** The menu opens on the Friends page, with the code to share. */
export function hostOnline() {
  createRoom();
  openScreen("friends");
  drive(true);
}

/** From Kelam Kabut to a room of its own, with the code to share. Back leads to the race again. */
export function hostRace() {
  if (useStage.getState().stage === "drive") { createRoom(); openScreen("friends"); }
  else hostOnline();
}

/** A room code however it was typed, or the one in a link. No code has a 1 or an l, so those were meant as an I. */
export function roomCodeIn(text: string): string | null {
  const code = (/[?&]room=([^&#\s]+)/.exec(text)?.[1] ?? text.replace(/[\s-]/g, "")).toLowerCase().replace(/[1l]/g, "i");
  return isRoomCode(code) ? code : null;
}

/** False when there is no room in the text. */
export function joinOnline(text: string): boolean {
  const code = roomCodeIn(text);
  if (!code) return false;
  joinRoom(code);
  openScreen("friends");
  drive(true, true);
  return true;
}
