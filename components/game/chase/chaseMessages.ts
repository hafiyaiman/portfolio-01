export const CHASE_MODES = ["wanted", "teams", "escape"] as const;
export type ChaseMode = typeof CHASE_MODES[number];
export const CHASE_NAMES = { wanted: "Everyone Is Wanted", teams: "Cops vs Robbers", escape: "Team Escape" };
export const CHASE_START = 8720;
export const CHASE_FINISH = 11350;
export const gridAt = (slot: number) => CHASE_START - slot * 8;
export const FIRST_UNIT = 8;
export const POLICE_UNITS = 6;
export const TRAFFIC_UNITS = 10;
export const LAST_UNIT = FIRST_UNIT + POLICE_UNITS + TRAFFIC_UNITS;

export function chaseMode(value: unknown): ChaseMode | null {
  return CHASE_MODES.find(mode => mode === value) ?? null;
}
export type ChaseRequest = { t: "chase-setup"; mode: ChaseMode } | { t: "chase-ready"; ready: boolean } | { t: "chase-start" } | { t: "chase-forfeit"; id: number } | { t: "chase-grid"; id: number };
export type ChaseRole = "runner" | "police";
export type ChaseOutcome = "driving" | "busted" | "escaped" | "left";
export type ChasePhase = "lobby" | "countdown" | "running" | "finished";
export type ChaseWinner = "police" | "runners" | "draw" | number;
export const BUST_SHOT_MS = 2400;
export type BustPatrol = { slot: number; position: [number, number, number]; rotation: [number, number, number, number] };
export type BustCapture = { at: number; patrol: BustPatrol[] };
export type ChaseDriver = {
  slot: number; name: string; role: ChaseRole; outcome: ChaseOutcome;
  grid: number; ready: boolean; level: number; bust: number; quiet: number;
  nearest: number | null; roadblock: number | null; metres: number; survived: number; at: number;
  capture?: BustCapture;
};
export type ChaseView = {
  id: number; mode: ChaseMode; phase: ChasePhase; host: number | null; staging: boolean;
  go: number; ends: number; now: number; winner: ChaseWinner | null; drivers: ChaseDriver[];
  captureFinished?: boolean;
};
export type ChaseImpact = { t: "chase-impact"; id: number; x: number; z: number; yaw: number; against?: number };
export type ChaseCorrection = { t: "chase-correct"; id: number; at: number; way: 1 | -1 };
export type ChaseMessage = { t: "chase"; chase: ChaseView | null } | ChaseImpact | ChaseCorrection;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const nullableNumber = (v: unknown) => v === null || finite(v);
const slot = (v: unknown) => finite(v) && Number.isInteger(v) && v >= 0 && v < FIRST_UNIT;
const fields = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const coordinates = (v: unknown, length: number) => Array.isArray(v) && v.length === length && v.every(finite);

function capture(value: unknown): boolean {
  const v = fields(value);
  return !!v && finite(v.at) && Array.isArray(v.patrol) && v.patrol.length === 2 && v.patrol.every(car => {
    const pose = fields(car);
    return !!pose && finite(pose.slot) && Number.isInteger(pose.slot) && pose.slot >= 0 && pose.slot < FIRST_UNIT + POLICE_UNITS &&
      coordinates(pose.position, 3) && coordinates(pose.rotation, 4) && Math.hypot(...pose.rotation as number[]) > 0.5;
  });
}

export function readChaseRequest(v: Record<string, unknown>): ChaseRequest | null {
  if (v.t === "chase-setup") {
    const mode = chaseMode(v.mode);
    return mode ? { t: v.t, mode } : null;
  }
  if (v.t === "chase-ready" && typeof v.ready === "boolean") return { t: v.t, ready: v.ready };
  if (v.t === "chase-start") return { t: v.t };
  if ((v.t === "chase-forfeit" || v.t === "chase-grid") && finite(v.id)) return { t: v.t, id: v.id };
  return null;
}

function driver(value: unknown): boolean {
  const v = fields(value);
  return !!v && slot(v.slot) && typeof v.name === "string" && v.name.length <= 32 &&
    (v.role === "police" || v.role === "runner") &&
    (v.outcome === "driving" || v.outcome === "left" || v.outcome === "escaped" || v.outcome === "busted") &&
    typeof v.ready === "boolean" && [v.grid, v.level, v.bust, v.quiet, v.metres, v.survived].every(finite) &&
    nullableNumber(v.nearest) && nullableNumber(v.roadblock) && finite(v.at) && (v.capture === undefined || capture(v.capture));
}

export function readChaseMessage(v: Record<string, unknown>): ChaseMessage | null {
  if (v.t === "chase-correct")
    return finite(v.id) && finite(v.at) && (v.way === 1 || v.way === -1) ? { t: v.t, id: v.id, at: v.at, way: v.way } : null;
  if (v.t === "chase-impact") {
    if ([v.id, v.x, v.z, v.yaw].every(finite) && (v.against === undefined || (typeof v.against === "number" && Number.isInteger(v.against) && v.against >= 0 && v.against < LAST_UNIT))) return v as ChaseImpact;
    return null;
  }
  if (v.t === "chase" && v.chase === null) return { t: v.t, chase: null };
  const c = fields(v.chase);
  if (v.t !== "chase" || !c || !chaseMode(c.mode) || typeof c.staging !== "boolean" ||
    !(c.phase === "lobby" || c.phase === "countdown" || c.phase === "running" || c.phase === "finished") ||
    !(c.host === null || slot(c.host)) ||
    !(c.winner === null || c.winner === "police" || c.winner === "runners" || c.winner === "draw" || slot(c.winner)) ||
    ![c.id, c.go, c.ends, c.now].every(finite) || (c.captureFinished !== undefined && typeof c.captureFinished !== "boolean") || !Array.isArray(c.drivers) ||
    c.drivers.length > FIRST_UNIT || !c.drivers.every(driver)) return null;
  return { t: "chase", chase: c as ChaseView };
}
