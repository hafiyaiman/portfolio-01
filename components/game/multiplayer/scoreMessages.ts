import { isClass, readRide, type CarClass } from "../garage/carClass.ts";
import { isCar, type CarId, type SetupId } from "../garage/catalog.ts";
import { cleanName, isId, isRoomCode } from "./protocol.ts";
import { isMode, isRoad, type Mode, type ScoredKind, type Road } from "./raceMessages.ts";
import { isRoute, type RouteId } from "./raceRoutes.ts";

/** Sent as text to POST /scores. `key` is the player's secret, `number` is what others may see of it. */
export type ScoreRequest =
  | { t: "list"; key: string; route: RouteId; road: Road; room?: string; /** Only the results in this car. */ car?: CarId; /** Only those of this class. Not together with `car`. */ cls?: CarClass }
  | { t: "start"; key: string; kind: ScoredKind; route: RouteId; road: Road; car: CarId; setup?: SetupId }
  | { t: "progress"; key: string; run: string; metres: number; points: number }
  | { t: "finish"; key: string; run: string; name: string; time: number; points: number; mode?: Mode }
  | { t: "show"; key: string; show: boolean }
  /** The list of the AWAS cameras, and a speed that one of them has caught. */
  | { t: "awas-list"; key: string }
  | { t: "awas"; key: string; name: string; car: CarId; kmh: number }
  | OwnerRequest;
export type OwnerRequest = { t: "owner"; owner: string; /** Whose lists are shown, and where `remove` with a kind takes a result from. */ route: RouteId; road: Road } & ({ act: "list" } | { act: "block" | "unblock" | "remove"; number: number; kind?: ScoredKind });

/** `result` is ms or points, and on the list of the cameras km/h. */
export type ScoreRow = { place: number; name: string; number: number | null; car: CarId; setup?: SetupId; mode?: Mode; result: number; you?: true };
/** `own` is the player's row when it is too far down for `rows`, and `near` is that row among its neighbours. `of`: how many there are. An older server leaves out `of` and `near`. */
export type ScoreList = { rows: ScoreRow[]; own: ScoreRow | null; of?: number; near?: ScoreRow[] };
/** Of one route. */
export type ScoreLists = Record<ScoredKind, ScoreList>;
export type ListReply = { global: ScoreLists; room?: ScoreLists; /** The player wants to be on the global list. */ shown: boolean; /** Which road the lists are of. An older server knows dry ones only and leaves it out. */ road?: Road; /** This server knows classes. */ classes?: true; /** Whose lists these are. None: Open. */ cls?: CarClass };

/** The fastest at the AWAS cameras. */
export type AwasReply = { speeds: ScoreList; shown: boolean };

/** `improved`: the run was the player's best on this list. */
export type Standing = { place: number; best: number; improved: boolean };
const REASONS = ["paused", "unchecked", "points", "blocked"] as const;
export type ScoreNews =
  /** Null: not on that list. */
  | { counted: true; global: Standing | null; room: Standing | null; /** The global list could not be reached. */ missed?: true; /** The places among the cars of the same class. */ inClass?: { cls: CarClass; global: Standing | null; room: Standing | null } }
  | { counted: false; why: (typeof REASONS)[number] };

type Fields = Record<string, unknown>;
const isPositive = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
const isKind = (value: unknown): value is ScoredKind => value === "time" || value === "drift";
export const isKey = (value: unknown): value is string => typeof value === "string" && /^[\w-]{24,64}$/.test(value);

function object(value: unknown): Fields | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Fields : null;
}

export function parseScoreRequest(text: string): ScoreRequest | null {
  if (text.length > 512) return null;
  let value: Fields | null;
  try { value = object(JSON.parse(text)); } catch { return null; }
  if (!value) return null;
  const { t, key, room, kind, car, run, metres, points, time, show, owner, act, number, cls, setup, mode, route = "full", road = "dry" } = value;
  if (!isRoute(route) || !isRoad(road)) return null;
  if (t === "owner") {
    if (typeof owner !== "string") return null;
    if (act === "list") return { t, owner, route, road, act };
    if ((act !== "block" && act !== "unblock" && act !== "remove") || !isCount(number)) return null;
    return { t, owner, route, road, act, number, ...(isKind(kind) && { kind }) };
  }
  if (!isKey(key)) return null;
  if (t === "list") {
    if ((room !== undefined && !isRoomCode(room)) || (car !== undefined && !isCar(car))) return null;
    if (cls !== undefined && (!isClass(cls) || car !== undefined)) return null;
    return { t, key, route, road, ...(room !== undefined && { room }), ...(car !== undefined && { car }), ...(cls !== undefined && { cls }) };
  }
  if (t === "show") return typeof show === "boolean" ? { t, key, show } : null;
  if (t === "awas-list") return { t, key };
  if (t === "awas") {
    const { kmh } = value, driver = typeof value.name === "string" ? cleanName(value.name) : "";
    return driver && isCar(car) && isPositive(kmh) ? { t, key, name: driver, car, kmh } : null;
  }
  // Only the S15 scores drift points.
  if (t === "start") {
    const ride = readRide(car, setup);
    if (!isKind(kind) || !isCar(car) || (kind === "drift" && car !== "s15") || (setup !== undefined && !ride)) return null;
    return { t, key, kind, route, road, car, ...(ride && { setup: ride.setup }) };
  }
  if (!isId(run) || !isPositive(points)) return null;
  if (t === "progress") return isPositive(metres) ? { t, key, run, metres, points } : null;
  const name = typeof value.name === "string" ? cleanName(value.name) : "";
  if (t !== "finish" || !name || !isPositive(time) || (mode !== undefined && !isMode(mode))) return null;
  return { t, key, run, name, time, points, ...(mode && { mode }) };
}

function readRow(value: unknown): ScoreRow | null {
  const fields = object(value);
  if (!fields) return null;
  const { place, name, number, car, setup, mode, result, you } = fields;
  if (!isCount(place) || typeof name !== "string" || !(number === null || isCount(number)) || !isCar(car) || !isPositive(result)) return null;
  // A later server may know setups and modes that this page does not. They are left out, and the list stays.
  const ride = readRide(car, setup);
  return { place, name, number, car, ...(ride && { setup: ride.setup }), ...(isMode(mode) && { mode }), result, ...(you === true && { you }) };
}

function readList(value: unknown): ScoreList | null {
  const list = object(value);
  if (!list || !Array.isArray(list.rows)) return null;
  const rows = list.rows.map(readRow), own = list.own === null ? null : readRow(list.own);
  const { of, near: around } = list, near = Array.isArray(around) ? around.map(readRow) : [];
  if (!rows.every(row => row !== null) || !near.every(row => row !== null) || (!own && list.own !== null)) return null;
  if ((of !== undefined && of !== 0 && !isCount(of)) || (around !== undefined && !Array.isArray(around))) return null;
  return { rows, own, ...(of !== undefined && { of }), ...(around !== undefined && { near }) };
}

function readLists(value: unknown): ScoreLists | null {
  const fields = object(value), [time, drift] = [readList(fields?.time), readList(fields?.drift)];
  return time && drift ? { time, drift } : null;
}

export function parseListReply(value: unknown): ListReply | null {
  const fields = object(value), global = readLists(fields?.global);
  if (!fields || !global || typeof fields.shown !== "boolean") return null;
  const { road, cls } = fields;
  if ((road !== undefined && !isRoad(road)) || (cls !== undefined && !isClass(cls))) return null;
  const room = readLists(fields.room);
  return { global, ...(room && { room }), shown: fields.shown, ...(road && { road }), ...(fields.classes === true && { classes: true }), ...(cls && { cls }) };
}

export function parseAwasReply(value: unknown): AwasReply | null {
  const fields = object(value), speeds = readList(fields?.speeds);
  return speeds && typeof fields?.shown === "boolean" ? { speeds, shown: fields.shown } : null;
}

export function parseScoreNews(value: unknown): ScoreNews | null {
  const fields = object(value);
  if (!fields) return null;
  if (fields.counted === false) {
    const why = REASONS.find(reason => reason === fields.why);
    return why ? { counted: false, why } : null;
  }
  if (fields.counted !== true) return null;
  const read = (entry: unknown): Standing | null | undefined => {
    if (entry === null) return null;
    const standing = object(entry);
    if (!standing || !isCount(standing.place) || !isPositive(standing.best) || typeof standing.improved !== "boolean") return undefined;
    return { place: standing.place, best: standing.best, improved: standing.improved };
  };
  const standings = (entry: Fields) => {
    const global = read(entry.global), room = read(entry.room);
    return global === undefined || room === undefined ? null : { global, room };
  };
  const overall = standings(fields);
  if (!overall) return null;
  const news = { counted: true as const, ...overall, ...(fields.missed === true && { missed: true as const }) };
  if (fields.inClass === undefined) return news;
  const entry = object(fields.inClass), within = entry && standings(entry);
  return within && isClass(entry.cls) ? { ...news, inClass: { cls: entry.cls, ...within } } : null;
}
