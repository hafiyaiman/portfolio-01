import { parsePacks, type PackView } from "../packs/packMessages.ts";
import { parseRace, parseRaceRequest, type RaceRequest, type RaceView } from "./raceMessages.ts";
import { cleanPlate, type SetupId } from "../garage/catalog.ts";
import { carIn } from "../garage/buildCode.ts";
import { readRide } from "../garage/carClass.ts";
import { isKey, parseScoreNews, type ScoreNews } from "./scoreMessages.ts";
import { isEmoteId, type EmoteId } from "./emotes.ts";
import { LAST_UNIT, readChaseMessage, readChaseRequest, type ChaseMessage, type ChaseRequest } from "../chase/chaseMessages.ts";

export const PROTOCOL = 3, MAX_PLAYERS = 8, STATE_BYTES = 48;
export const CLOSE = { full: 4001, version: 4002, invalid: 4003, replaced: 4004, busy: 4005, daily: 4006, tooFast: 4008 } as const;

const STATUSES = ["driving", "paused", "workshop", "away"] as const;
export type Status = (typeof STATUSES)[number];
type Triple = [number, number, number];

/** Roof lights of a police car: off, flashing, flashing with the siren. */
export type Siren = 0 | 1 | 2;
export type CarState = {
  slot: number;
  status: Status;
  braking: boolean;
  reversing: boolean;
  handbrake: boolean;
  horn: boolean;
  highBeam: boolean;
  /** Switched off. The high beam can still flash. */
  lightsOff: boolean;
  /** Roof lights and siren of a police car. */
  siren: Siren;
  /** 0..255. Changes when the car jumps instead of driving. */
  teleport: number;
  /** Server clock in ms, unsigned 32 bit. */
  time: number;
  position: Triple;
  rotation: [number, number, number, number];
  /** World m/s. */
  velocity: Triple;
  /** World rad/s. */
  spin: Triple;
  /** Radians, positive to the driver's left. */
  steer: number;
  /** One bit per wheel. */
  contacts: number;
  rpm: number;
  throttle: number;
  rearOmega: number;
  /** Metres from Sempah, or null while unknown. */
  routeDistance: number | null;
};

export type Lights = "off" | "low" | "high";
/** What the headlamps show. */
export const lightsOf = ({ highBeam, lightsOff }: CarState): Lights => highBeam ? "high" : lightsOff ? "off" : "low";

// Length of the route, repeated here so the room server does not bundle the road.
const ROUTE_END = 23390.87;
const UNKNOWN_DISTANCE = 65535;
const FARTHEST = 100_000;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const int16 = (value: number) => clamp(Math.round(value), -32767, 32767);

const triple = (read: (i: number) => number): Triple => [read(0), read(1), read(2)];
const turnOf = (view: DataView) => [0, 1, 2, 3].map(i => view.getInt16(20 + i * 2, true));

/** Little-endian. The layout is listed in the multiplayer plan; change PROTOCOL with it, and whenever roads or coordinates move. */
export function encodeState(state: CarState, into = new ArrayBuffer(STATE_BYTES)): ArrayBuffer {
  const view = new DataView(into);
  view.setUint8(0, PROTOCOL);
  view.setUint8(1, state.slot);
  view.setUint8(2, Number(state.braking) | (Number(state.reversing) << 1) | (Number(state.handbrake) << 2) | (STATUSES.indexOf(state.status) << 3) | (Number(state.horn) << 5) | (Number(state.highBeam) << 6) | (Number(state.lightsOff) << 7));
  view.setUint8(3, state.teleport);
  view.setUint32(4, Math.round(state.time), true);
  for (let i = 0; i < 3; i++) {
    view.setFloat32(8 + i * 4, state.position[i], true);
    view.setInt16(28 + i * 2, int16(state.velocity[i] * 100), true);
    view.setInt16(34 + i * 2, int16(state.spin[i] * 1000), true);
  }
  for (let i = 0; i < 4; i++) view.setInt16(20 + i * 2, int16(state.rotation[i] * 32767), true);
  view.setInt8(40, clamp(Math.round(state.steer * 100), -127, 127));
  view.setUint8(41, state.contacts | (state.siren << 4));
  view.setUint8(42, clamp(Math.round(state.rpm / 40), 0, 255));
  view.setUint8(43, clamp(Math.round(state.throttle * 255), 0, 255));
  view.setInt16(44, int16(state.rearOmega * 100), true);
  view.setUint16(46, state.routeDistance === null ? UNKNOWN_DISTANCE : clamp(Math.floor(state.routeDistance * 2), 0, UNKNOWN_DISTANCE - 1), true);
  return into;
}

/** Where a car is and what it is doing, for the referee of a pack race. */
export type CarPlace = Pick<CarState, "status" | "teleport" | "position" | "routeDistance">;

/** Null for a state that no page would show. */
export function readPlace(data: ArrayBuffer, slots = MAX_PLAYERS): CarPlace | null {
  if (data.byteLength !== STATE_BYTES) return null;
  const view = new DataView(data);
  if (view.getUint8(0) !== PROTOCOL || view.getUint8(1) >= slots) return null;
  const position = triple(i => view.getFloat32(8 + i * 4, true));
  // Written so that NaN fails too.
  if (!position.every(value => Math.abs(value) < FARTHEST)) return null;
  if (Math.hypot(...turnOf(view)) < 16000) return null;
  const half = view.getUint16(46, true), routeDistance = half === UNKNOWN_DISTANCE ? null : half / 2;
  if (routeDistance !== null && routeDistance > ROUTE_END) return null;
  return { status: STATUSES[(view.getUint8(2) >> 3) & 3], teleport: view.getUint8(3), position, routeDistance };
}

export function decodeState(data: ArrayBuffer, units = false): CarState | null {
  const place = readPlace(data, units ? LAST_UNIT : MAX_PLAYERS);
  if (!place) return null;
  const view = new DataView(data), flags = view.getUint8(2), turn = turnOf(view), length = Math.hypot(...turn);
  return {
    ...place,
    slot: view.getUint8(1),
    braking: (flags & 1) !== 0,
    reversing: (flags & 2) !== 0,
    handbrake: (flags & 4) !== 0,
    // These three were added later. A page from before them sends 0 and ignores them.
    horn: (flags & 32) !== 0,
    highBeam: (flags & 64) !== 0,
    lightsOff: (flags & 128) !== 0,
    time: view.getUint32(4, true),
    rotation: [turn[0] / length, turn[1] / length, turn[2] / length, turn[3] / length],
    velocity: triple(i => view.getInt16(28 + i * 2, true) / 100),
    spin: triple(i => view.getInt16(34 + i * 2, true) / 1000),
    steer: view.getInt8(40) / 100,
    contacts: view.getUint8(41) & 15,
    // Added later, in bits that a page from before then sends as 0 and ignores.
    siren: Math.min(2, (view.getUint8(41) >> 4) & 3) as Siren,
    rpm: view.getUint8(42) * 40,
    throttle: view.getUint8(43) / 255,
    rearOmega: view.getInt16(44, true) / 100,
  };
}

/** `plate` is the text of the number plate. Pages and rooms from before then leave it out. */
export type Player = { slot: number; name: string; build: string; plate?: string; setup?: SetupId };
/** A player's number on the maps, the same for everyone in the room. */
export const playerNumber = (slot: number) => slot + 1;
export const numberedName = ({ slot, name }: Player) => `${playerNumber(slot)}. ${name}`;
export type ClientMessage =
  | { t: "hello"; v: number; token: string; name: string; build: string; plate?: string; setup?: SetupId; /** The race this page is still in. */ race?: number; /** The player's secret for the leaderboards. */ key?: string; /** This page knows wet roads. */ wet?: true; /** This page knows pack races. */ packs?: true; /** This page knows classes. */ classes?: true }
  | RaceRequest | ChaseRequest
  | { t: "profile"; name: string; build: string; plate?: string; setup?: SetupId }
  | { t: "emote"; id: EmoteId }
  | { t: "ping"; at: number };
export type ServerMessage =
  | ChaseMessage
  | { t: "welcome"; slot: number; players: Player[]; race: RaceView | null; emotes?: true; classes?: true; chases?: true }
  | { t: "emote"; slot: number; id: EmoteId }
  | { t: "race"; race: RaceView | null }
  /** After each change, and after the welcome. */
  | { t: "packs"; packs: PackView }
  | { t: "join" | "profile"; player: Player }
  | { t: "leave"; slot: number }
  | { t: "pong"; at: number; server: number }
  /** How this player's finished race counts on the leaderboards. */
  | { t: "scored"; race: number; news: ScoreNews };

export const MAX_NAME = 16;

/** Plain text of at most MAX_NAME characters, or "" when nothing readable is left. */
export function cleanName(name: string): string {
  const plain = name.replace(/\s+/gu, " ").replace(/\p{C}/gu, "").replace(/ +/g, " ").trim();
  return Array.from(plain).slice(0, MAX_NAME).join("").trim();
}

type Fields = Record<string, unknown>;

function readObject(text: string, longest: number): Fields | null {
  if (text.length > longest) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : null;
  } catch {
    return null;
  }
}

const isSlot = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < MAX_PLAYERS;
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function readProfile(value: Fields) {
  if (typeof value.name !== "string" || typeof value.build !== "string" || !/^\d{1,16}$/.test(value.build)) return null;
  const plate = cleanPlate(value.plate), ride = readRide(carIn(value.build), value.setup);
  return { name: cleanName(value.name), build: value.build, ...(plate && { plate }), ...(ride && { setup: ride.setup }) };
}

function readPlayer(value: unknown): Player | null {
  if (!value || typeof value !== "object") return null;
  const fields = value as Fields, profile = readProfile(fields);
  return profile && isSlot(fields.slot) ? { slot: fields.slot, ...profile } : null;
}

export function parseClientMessage(text: string): ClientMessage | null {
  const value = readObject(text, 512);
  if (!value) return null;
  if (value.t === "ping") return isNumber(value.at) ? { t: "ping", at: value.at } : null;
  if (value.t === "emote") return isEmoteId(value.id) ? { t: "emote", id: value.id } : null;
  if (typeof value.t === "string" && value.t.startsWith("race-")) return parseRaceRequest(value);
  if (typeof value.t === "string" && value.t.startsWith("chase-")) return readChaseRequest(value);
  if (value.t !== "hello" && value.t !== "profile") return null;
  // Other versions may send other fields, and still have to be told to update.
  if (value.t === "hello" && isNumber(value.v) && value.v !== PROTOCOL) return { t: "hello", v: value.v, token: "", name: "", build: "" };
  const profile = readProfile(value);
  if (!profile) return null;
  if (value.t === "profile") return { t: "profile", ...profile };
  if (value.v !== PROTOCOL || typeof value.token !== "string" || !/^[\w-]{8,64}$/.test(value.token)) return null;
  return { t: "hello", v: PROTOCOL, token: value.token, ...profile, ...(isNumber(value.race) && { race: value.race }), ...(isKey(value.key) && { key: value.key }), ...(value.wet === true && { wet: true as const }), ...(value.packs === true && { packs: true as const }), ...(value.classes === true && { classes: true as const }) };
}

export function parseServerMessage(text: string): ServerMessage | null {
  const value = readObject(text, 4096);
  if (!value) return null;
  if (value.t === "chase" || value.t === "chase-impact" || value.t === "chase-correct") return readChaseMessage(value);
  if (value.t === "pong") return isNumber(value.at) && isNumber(value.server) ? { t: "pong", at: value.at, server: value.server } : null;
  if (value.t === "leave") return isSlot(value.slot) ? { t: "leave", slot: value.slot } : null;
  if (value.t === "emote") return isSlot(value.slot) && isEmoteId(value.id) ? { t: "emote", slot: value.slot, id: value.id } : null;
  if (value.t === "join" || value.t === "profile") {
    const player = readPlayer(value.player);
    return player && { t: value.t, player };
  }
  if (value.t === "race") {
    const race = parseRace(value.race);
    return race || value.race === null ? { t: "race", race } : null;
  }
  if (value.t === "packs") {
    const packs = parsePacks(value.packs);
    return packs && { t: "packs", packs };
  }
  if (value.t === "scored") {
    const news = parseScoreNews(value.news);
    return news && isNumber(value.race) ? { t: "scored", race: value.race, news } : null;
  }
  if (value.t !== "welcome" || !isSlot(value.slot) || !Array.isArray(value.players)) return null;
  const players = value.players.map(readPlayer);
  return players.every(player => player !== null)
    ? { t: "welcome", slot: value.slot, players, race: parseRace(value.race), ...(value.emotes === true && { emotes: true }), ...(value.classes === true && { classes: true }), ...(value.chases === true && { chases: true }) }
    : null;
}

const CODE_LETTERS = "abcdefghijkmnpqrstuvwxyz23456789";

const randomLetters = (count: number) => Array.from(crypto.getRandomValues(new Uint8Array(count)), byte => CODE_LETTERS[byte & 31]).join("");

/** Short enough to read out. It is the only key to a room: a billion codes, and the server slows down whoever tries many. */
export const newRoomCode = () => randomLetters(6);
/** 60 random bits, for what nobody types. */
export const newId = () => randomLetters(12);

/** In capitals and in threes: "K7M 2XP". */
export const showCode = (code: string) => code.toUpperCase().replace(/...(?=.)/g, "$& ");

export const isId = (value: unknown): value is string => typeof value === "string" && /^[a-km-np-z2-9]{12}$/.test(value);

/** Links from before the short codes have twelve letters. */
export const isRoomCode = (value: unknown): value is string => isId(value) || (typeof value === "string" && /^[a-km-np-z2-9]{6}$/.test(value));
