import { MAX_PLAYERS, type Player } from "../components/game/multiplayer/protocol.ts";

/** What a socket that has joined remembers, also while the room sleeps. */
export type Seat = Player & { token: string };

/** Null when the room is full. A token that is already seated takes its own seat over. */
export function takeSeat(seats: Seat[], token: string): { slot: number; replaces: boolean } | null {
  const own = seats.find(seat => seat.token === token);
  if (own) return { slot: own.slot, replaces: true };
  for (let slot = 0; slot < MAX_PLAYERS; slot++)
    if (!seats.some(seat => seat.slot === slot)) return { slot, replaces: false };
  return null;
}

/** Allows bursts, because packets held back by a network stall arrive together. */
export class RateLimit {
  private readonly perSecond: number;
  private readonly saved: number;
  private left: number;
  private at: number | null = null;

  constructor(perSecond = 40, saved = 300) {
    this.perSecond = perSecond;
    this.saved = this.left = saved;
  }

  take(now: number): boolean {
    this.left = Math.min(this.saved, this.left + ((now - (this.at ?? now)) / 1000) * this.perSecond);
    this.at = now;
    if (this.left < 1) return false;
    this.left--;
    return true;
  }
}

/** Browsers always send an origin. A program can invent one, so this only keeps other sites out. */
export function originAllowed(origin: string | null, allowed: string): boolean {
  return origin === null || allowed.split(",").some(entry => entry.trim() === origin && origin !== "");
}

/** Codes such as 1005 and 1006 only describe a close and may not be sent. */
export const closeReply = (code: number) => (code >= 3000 && code <= 4999 ? code : 1000);
