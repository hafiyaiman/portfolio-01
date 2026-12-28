import { inRoom } from "../multiplayer/useRoomStore.ts";
import { MAX_NAME, numberedName, type Player } from "../multiplayer/protocol.ts";
import type { Unreachable, Whereabouts } from "../multiplayer/teleport.ts";
import type { RoomState, RoomStatus } from "../multiplayer/useRoomStore.ts";
import type { MenuRow } from "./RowList";

export type FriendsActions = {
  create(): void; join(): void; retry(): void; cancel(): void; leave(): void;
  driveAlone(): void; copy(): void; reload(): void;
  /** Goes to the friend in a slot. */
  teleport(slot: number): void;
  /** Puts the cursor in the field of a row. */
  edit(id: string): void;
  /** Returns the name that is kept. */
  rename(name: string): string;
};

const MESSAGES: Record<RoomStatus, string> = {
  solo: "Create a room and send its link to up to seven friends. You drive the same mountain together.",
  invited: "You are invited to drive with friends.",
  badlink: "This invite link is not complete. Ask your friend to send it again.",
  connecting: "Connecting to the room.",
  joined: "",
  reconnecting: "Connection lost. Trying to reconnect.",
  full: "Room is full. Eight people are already driving. Ask a friend to leave, or create your own room.",
  busy: "The servers are busy. Too many people are driving online right now. Try again later, or keep driving alone.",
  daily: "Online rooms have reached today's limit. They open again at 8:00 am Malaysia time. You can keep driving alone.",
  replaced: "This room is open in another tab. Join here instead?",
  outdated: "This link needs a newer version of the game. Reload the page.",
  unavailable: "Rooms are not available right now. You can keep driving alone, or try again later.",
};

const REFUSED: ReadonlySet<RoomStatus> = new Set(["badlink", "full", "busy", "daily", "replaced", "outdated", "unavailable"]);
const refused = (status: RoomStatus) => REFUSED.has(status);

export function roomMessage({ status, players }: RoomState): string {
  if (status !== "joined") return MESSAGES[status];
  return players.length ? "You are driving together." : "Nobody else is here yet. Send the invite link to a friend.";
}

/** For screen readers. */
export function roomNews(room: RoomState): string {
  if (refused(room.status)) return roomMessage(room);
  return room.status === "solo" || room.status === "invited" ? "" : room.news;
}

/** `raceOn`: others are racing, and this player is not. */
export function roomBadge({ status, players }: RoomState, raceOn = false): string | null {
  if (status === "solo" || status === "invited" || status === "badlink") return null;
  if (status === "joined") return `${players.length ? `${players.length + 1} drivers` : "1 driver"}${raceOn ? ", race running" : ""}`;
  if (status === "connecting") return "Connecting";
  return status === "reconnecting" ? "Reconnecting" : "Not connected";
}

/** The same on Home, where there is room to say what it is about. */
export function homeBadge(room: RoomState, raceOn = false): string | null {
  const badge = roomBadge(room, raceOn);
  return badge && `${inRoom(room.status) ? "In a room" : "Your room"}: ${badge}`;
}

/** How copying went. The link is shown when the browser refused. */
export type Copying = { link: string | null; copied: boolean };

const UNREACHABLE: Record<Unreachable, { note: string; help: (name: string) => string }> = {
  unknown: { note: "No position", help: name => `The game does not know yet where ${name} is.` },
  workshop: { note: "In the menus", help: name => `${name} is in the menus. You can go there once they drive again.` },
  away: { note: "Away", help: name => `${name} has left the game window. You can go there once they are back.` },
  silent: { note: "No signal", help: name => `${name} has lost the connection. Try again in a moment.` },
  loading: { note: "Loading", help: name => `Your car is still loading. Then you can go to ${name}.` },
};

const inWords = (metres: number) => (metres < 1000 ? `${metres} m` : `${(metres / 1000).toFixed(1)} km`);

function friendRow(player: Player, place: Whereabouts, teleport: FriendsActions["teleport"], locked: boolean, onRoad: boolean): MenuRow {
  const { slot, name } = player, row = { id: `player-${slot}`, label: numberedName(player) };
  // On Home the own car is not there, so nobody's distance is known.
  if (!onRoad && (!("reason" in place) || place.reason === "loading")) return { ...row, help: "Continue driving to go to them.", unavailable: true, run: () => {} };
  if ("reason" in place) {
    const { note, help } = UNREACHABLE[place.reason];
    return { ...row, note, help: help(name), unavailable: true, run: () => {} };
  }
  if (locked) return { ...row, note: inWords(place.metres), help: "Finish or leave the race first.", unavailable: true, run: () => {} };
  // The help is read aloud whenever it changes, so the distance stays out of it.
  return { ...row, note: inWords(place.metres), help: `Go to ${name}. You start just behind them and keep your score.`, run: () => teleport(slot) };
}

/** Where each friend is, by slot. */
export type Places = Partial<Record<number, Whereabouts>>;

export function friendsRows(room: RoomState, copying: Copying | null, actions: FriendsActions, places: Places, locked = false, onRoad = true): MenuRow[] {
  const name: MenuRow = {
    id: "name", label: "Name", help: "Friends see this name above your car.", run: () => actions.edit("name"),
    input: { value: room.name, maxLength: MAX_NAME, onCommit: actions.rename },
  };
  const create: MenuRow = { id: "create", label: "Create room", help: "Start a private room. Only people with the link can join.", run: actions.create };
  const join: MenuRow = { id: "join", label: "Join room", help: "Drive with everyone in this room.", run: actions.join };
  const retry: MenuRow = { id: "retry", label: "Try again", help: "Try to join the room again.", run: actions.retry };
  const alone: MenuRow = { id: "alone", label: "Drive alone", help: "Drive without friends.", run: actions.driveAlone };
  switch (room.status) {
    case "solo": return [create, name];
    case "invited": case "replaced": return [join, name, alone];
    case "badlink": return [create, name, alone];
    case "connecting": return [{ id: "cancel", label: "Cancel", help: "Stop connecting and stay alone.", run: actions.cancel }, name];
    case "full": return [retry, create, name, alone];
    case "outdated": return [{ id: "reload", label: "Reload", help: "Load the newest version of the game.", run: actions.reload }, name, alone];
    case "busy": case "daily": case "unavailable": return [retry, name, alone];
    default: return [
      {
        id: "copy", label: copying?.copied ? "Link copied" : "Copy invite link", help: "Send the link to your friends. It opens this room.",
        run: copying?.link ? () => actions.edit("copy") : actions.copy,
        ...(copying?.link && { input: { value: copying.link, readOnly: true } }),
      },
      name,
      ...room.players.map(player => friendRow(player, places[player.slot] ?? { reason: "unknown" }, actions.teleport, locked, onRoad)),
      { id: "leave", label: "Leave room", help: "Your friends stay. You drive on alone.", run: actions.leave },
    ];
  }
}

export const rowId = (row: MenuRow) => row.id ?? row.label;

/** Which row is selected. Without an id, whatever is at the index. */
export type Selection = { id: string | null; index: number };

/** Follows the selected row while others come and go. */
export function keepSelection({ id, index }: Selection, ids: string[]): Selection {
  const found = id === null ? index : ids.indexOf(id);
  const next = Math.max(0, Math.min(ids.length - 1, found < 0 ? index - 1 : found));
  return { id: ids[next] ?? null, index: next };
}
