import { MAX_PLAYERS, type Player } from "../components/game/multiplayer/protocol.ts";

/** What a socket that has joined remembers, also while the room sleeps. */
export type Seat = Player & { token: string; /** For the leaderboards. */ key?: string; /** The page knows wet roads. */ wet?: true; /** The page knows pack races. */ packs?: true; /** The page knows classes. */ classes?: true };

/** Null when the room is full. A token that is already seated takes its own seat over. Held seats wait for their players. */
export function takeSeat(seats: Seat[], token: string, held: { token: string; slot: number }[] = []): { slot: number; replaces: boolean } | null {
  const own = seats.find(seat => seat.token === token);
  if (own) return { slot: own.slot, replaces: true };
  const waiting = held.find(seat => seat.token === token && !seats.some(({ slot }) => slot === seat.slot));
  if (waiting) return { slot: waiting.slot, replaces: false };
  for (let slot = 0; slot < MAX_PLAYERS; slot++)
    if (![...seats, ...held.filter(seat => seat.token !== token)].some(seat => seat.slot === slot)) return { slot, replaces: false };
  return null;
}

/** How many people are online in every room together. */
export class Headcount {
  readonly rooms: Record<string, number>;
  private readonly most: number;
  /** When each room last spoke for itself. */
  private readonly heard = new Map<string, number>();
  private news = 0;

  constructor(most: number, rooms: Record<string, number> = {}) {
    this.most = most;
    this.rooms = rooms;
  }

  /** A room asks to have this many people. A refusal changes nothing. */
  enter(room: string, people: number): boolean {
    let total = people;
    for (const other of Object.values(this.others(room))) total += other;
    if (total > this.most) return false;
    this.report(room, people);
    return true;
  }

  report(room: string, people: number) {
    this.heard.set(room, ++this.news);
    if (people > 0) this.rooms[room] = people;
    else delete this.rooms[room];
  }

  others(room: string): Record<string, number> {
    return Object.fromEntries(Object.entries(this.rooms).filter(([id]) => id !== room));
  }

  /** Marks the moment before rooms are asked how many people they have. */
  get now() { return this.news; }

  /** What a room answered, unless it has reported since it was asked. */
  correct(room: string, asked: number, people: number) {
    if ((this.heard.get(room) ?? 0) <= asked) this.report(room, people);
  }
}

/** Cloudflare refuses all work once the free allowance of the day is used up. */
export const isDailyLimit = (error: unknown) => /free tier/i.test(error instanceof Error ? error.message : "");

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
