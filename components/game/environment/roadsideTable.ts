/**
 * What stands beside the real road, by the metre of the route: the edges, kerbs, dividers, slopes and lamps.
 *
 * Survey of 1 January 2027, mainly from Google Street View of May 2024: docs/genting-views/survey-records.json
 * and roadside-by-kilometre.md. Lists are `metre type` of a survey stop or of a point checked between two,
 * placed on the road by its coordinates. `*` marks what is assumed rather than seen. Side 1 is the left of a
 * driver going up, and on the loop the left of the one way round; side -1 the other.
 */
import { CLIMB_LENGTH } from "./climb.ts";
import { ROUTE_LENGTH } from "./route.ts";

export type EdgeType = "rail" | "stone" | "hedge" | "parapet" | "stained" | "chevron" | "footway" | "verge";
export type DividerType = "concrete" | "stone" | "hedge" | "planter" | "strip" | "posts" | "rail" | "none";
export type KerbType = "yellow" | "white" | "plain" | "none";
export type SlopeType = "bank" | "low" | "tall" | "rock" | "anchored";
export type LampType = "twin" | "single" | "none";
export type Side = 1 | -1;
export type Row<T> = { from: number; to: number; side: Side; type: T; assumed?: true; source?: string }; // source: survey stop, e.g. "U7.50"
type Span<T> = Omit<Row<T>, "side">;

/** The survey's stops, two of the points checked between them, and the route metre of each. U: going up and round the loop; D: going down. */
const STOPS = `
  U0.10 96, U0.60 603, U1.10 1102, U1.60 1601, U2.10 2098, U2.60 2598, U3.10 3106, U3.60 3602, U4.10 4101, U4.60 4598,
  U5.10 5105, U5.60 5595, U6.10 6101, U6.60 6601, U7.10 7098, U7.30 7303, U7.50 7505, U7.70 7696, U7.90 7900, U8.00 8000, U8.10 8101,
  U8.30 8298, U8.50 8495, U8.70 8698, U8.90 8905, U9.10 9095, U9.30 9304, U9.80 9800, U10.30 10303, U10.80 10796,
  U11.30 11302, U11.80 11806, U12.30 12297, U12.80 12800,
  D0.30 297, D0.80 798, D1.30 1297, D1.80 1797, D2.30 2303, D2.80 2769, D3.30 3303, D3.55 3558, D3.80 3797, D4.30 4295, D4.80 4801,
  D5.30 5294, D5.80 5798, D6.30 6302, D6.80 6798, D7.30 7304, D7.50 7498, D7.70 7701, D7.90 7895, D8.10 8100, D8.30 8304,
  D8.70 8700, D8.90 8896, D9.10 9101, D9.30 9301, D9.80 9798, D10.30 10297, D10.80 10740, D11.30 11299, D11.80 11801,
  D12.30 12295, D12.80 12805,
  U13.30 13295, U13.50 13499, U13.70 13704, U13.90 13898, U14.10 14098, U14.30 14302, U14.50 14504, U14.70 14703,
  U14.90 14904, U15.10 15099, U15.30 15305, U15.50 15498, U15.70 15702, U15.90 15905, U16.10 16104, U16.30 16303,
  U16.50 16500, U16.70 16700, U16.90 16897, U17.10 17100, U17.30 17309, U17.50 17504, U17.70 17702, U17.90 17899,
  U18.10 18095, U18.30 18304, U18.50 18498, U18.70 18702, U18.90 18904, U19.10 19106, U19.30 19297, U19.50 19499,
  U19.70 19703, U19.90 19905, U20.10 20103, U20.30 20304, U20.50 20496, U20.70 20701, U20.90 20902, U21.10 21095,
  U21.30 21298, U21.50 21502, U21.70 21698, U21.90 21899, U22.10 22101, U22.30 22305, U22.50 22498, U22.70 22701,
  U22.90 22903, U23.10 23104
`.split(",").map(stop => { const [name, metre] = stop.trim().split(" "); return { name, at: Number(metre) }; });
/** Stops whose record names no lamp. */
const UNLIT = "U2.10 U5.60 U8.00 U8.70 U9.10 U11.80 D1.30 D8.70 D9.10 D11.80 D12.30 D12.80 U13.30 U13.50 U13.90 U14.30 U15.10 U16.90 U17.10 U19.10 U20.10 U20.70 U22.90".split(" ");
/** A stop speaks for a metre this near to it. */
const NAMED = 30, LIT = 100;

/** The stop a metre was seen at. `ways` is "U" or "D", the one whose view counts first. */
function stopAt(at: number, ways: string) {
  for (const way of ways) {
    const found = STOPS.find(stop => stop.name[0] === way && Math.abs(stop.at - at) <= NAMED);
    if (found) return found.name;
  }
}

/** Neighbours of one type, both seen or both assumed, become one row, but not across the start of the loop. */
function join<T>(rows: Span<T>[]) {
  const joined: Span<T>[] = [];
  for (const row of rows) {
    const last = joined.at(-1);
    if (!last || last.to === CLIMB_LENGTH || last.type !== row.type || last.assumed !== row.assumed) { joined.push({ ...row }); continue; }
    last.to = row.to;
    last.source ??= row.source;
  }
  return joined;
}

/** Rows of one stretch from its list: each stop's type runs to the middle between it and its neighbours. */
function stretch<T extends string>(list: string, from: number, to: number, ways: string) {
  const stops = list.split(",").map(stop => {
    const [metre, type] = stop.trim().split(" ");
    return { at: Number(metre), type: type.replace("*", "") as T, assumed: type.endsWith("*") };
  });
  return join(stops.map(({ at, type, assumed }, i): Span<T> => {
    const source = stopAt(at, ways);
    return {
      from: i ? (stops[i - 1].at + at) / 2 : from, to: i < stops.length - 1 ? (at + stops[i + 1].at) / 2 : to, type,
      ...(assumed && { assumed: true }), ...(source && { source }),
    };
  }));
}

/** Lays `change` over the metres from `from` to `to`; what remains of a row on either side keeps what it had. */
function cut<T>(rows: Span<T>[], from: number, to: number, change: Partial<Span<T>>) {
  return rows.flatMap(row => {
    const a = Math.max(row.from, from), b = Math.min(row.to, to);
    if (a >= b) return [row];
    const middle = { ...row, ...change, from: a, to: b };
    // A change to undefined takes the mark or the name away.
    if (!middle.assumed) delete middle.assumed;
    if (!middle.source) delete middle.source;
    return [{ ...row, to: a }, middle, { ...row, from: b }].filter(part => part.to > part.from);
  });
}

/** Rows whose ends are known and not taken from the stops around them: `from, to, type`, and the stop it was seen from. */
function exact<T extends string>(rows: Span<T>[], ...over: [from: number, to: number, type: string, source?: string][]) {
  for (const [from, to, type, source] of over)
    rows = cut(rows, from, to, { type: type.replace("*", "") as T, assumed: type.endsWith("*") || undefined, source });
  return join(rows);
}

const sided = <T>(left: Span<T>[], right: Span<T>[]): Row<T>[] => [...left.map(row => ({ ...row, side: 1 as const })), ...right.map(row => ({ ...row, side: -1 as const }))];
const climb = <T extends string>(list: string, ways: string) => stretch<T>(list, 0, CLIMB_LENGTH, ways);
const loop = <T extends string>(list: string) => stretch<T>(list, CLIMB_LENGTH, ROUTE_LENGTH, "U");

export const EDGES: readonly Row<EdgeType>[] = sided<EdgeType>(
  [...climb<EdgeType>(`96 stone, 357 verge, 606 stone, 1104 verge, 1602 stone, 2100 stone, 2598 stone, 3108 stone, 3600 stone, 4098 stone,
    4596 stone, 5106 stone, 5592 stone, 6102 stone, 6600 verge, 7099 verge, 7303 rail, 7507 stone, 7699 stone, 7903 stone, 8000 verge,
    8101 hedge, 8299 hedge, 8497 verge, 8701 stone, 8905 verge, 9097 stone, 9307 verge*, 9799 verge, 10303 verge, 10557 stone,
    10795 chevron, 11305 stone, 11809 stone, 12030 chevron, 12060 parapet, 12295 verge, 12552 rail, 12799 stone`, "U"),
  ...exact(loop<EdgeType>(`13297 rail, 13496 rail, 13705 stained, 13894 verge, 14094 hedge, 14293 stone, 14503 hedge, 14691 parapet, 14889 stained,
    15089 stone, 15288 chevron, 15488 stone, 15686 hedge, 15885 stone, 16085 verge*, 16283 verge*, 16482 hedge, 16680 stone,
    16870 hedge, 17079 hedge, 17279 stone, 17477 footway, 17676 footway, 17866 verge, 18066 footway, 18275 parapet,
    18465 footway, 18675 rail, 18790 parapet, 18875 rail, 19074 rail, 19267 footway, 19467 verge, 19675 stone, 19873 stone,
    20072 rail, 20271 stone, 20460 stone, 20657 rail, 20857 stained, 21056 stone, 21255 rail, 21455 stained, 21653 parapet,
    21853 stone, 22052 stained, 22251 rail, 22441 rail, 22650 stained, 22850 rail, 23049 rail`), [15300, 15440, "rail*"])],
  [...exact(climb<EdgeType>(`96 rail, 294 chevron, 798 rail, 1296 parapet, 1530 rail, 1800 chevron, 2304 parapet, 2766 rail, 3300 rail, 3558 verge,
    3798 rail*, 4296 parapet, 4800 stone, 5292 stone, 5553 verge, 5796 stone, 6060 rail, 6300 stone, 6798 rail, 7303 stone,
    7501 stone, 7699 rail, 7897 verge, 8101 stone, 8305 verge, 8623 verge, 8701 stone, 8899 stone, 9103 stone, 9204 parapet,
    9301 hedge, 9528 verge, 9799 hedge, 10041 rail, 10297 verge, 10530 stone, 10741 parapet, 11299 stone, 11803 stone,
    12295 stone, 12805 rail`, "DU"), [9600, 9700, "rail*", "D9.80"]),
  ...exact(loop<EdgeType>(`13297 verge, 13496 stone, 13705 stone, 13894 stone, 14094 verge, 14293 stained, 14503 stained, 14691 hedge, 14889 hedge,
    15089 stone, 15288 stone, 15488 stone, 15686 parapet, 15885 verge, 16085 verge, 16283 stone, 16482 rail, 16680 stone,
    16870 stone, 17079 hedge, 17279 hedge, 17477 stone, 17676 verge, 17866 hedge, 18066 stone, 18275 stone, 18465 parapet,
    18675 hedge, 18875 stone, 19074 stone, 19267 verge, 19467 verge, 19675 stone, 19873 rail, 20072 verge*, 20271 rail,
    20460 verge, 20657 stone, 20857 stone, 21056 stone, 21255 parapet, 21455 hedge, 21653 parapet, 21853 stone, 22052 stone,
    22251 verge, 22441 verge, 22650 stone, 22850 hedge, 23049 stone`), [14300, 14330, "stone*"], [14330, 14400, "rail*"])],
);

export const KERBS: readonly Row<KerbType>[] = sided<KerbType>(
  [...climb<KerbType>(`96 white, 357 plain, 606 white, 1104 white, 1602 yellow, 2100 yellow, 2598 none, 3108 plain, 3600 none, 4098 none,
    4596 yellow, 5106 none, 5592 none, 6102 none, 6600 plain, 7099 plain, 7303 none, 7507 none, 7699 none, 7903 yellow, 8000 yellow,
    8101 white, 8299 none, 8497 yellow, 8701 none, 8905 none, 9097 none, 9307 plain, 9799 plain, 10303 plain, 10795 none,
    11305 none, 11809 none, 12295 plain, 12799 none`, "U"),
  ...loop<KerbType>(`13705 none, 13894 plain, 14094 none, 16283 none, 16482 plain, 16680 none, 16870 yellow, 17079 none, 17279 none,
    17477 yellow, 17676 yellow, 17866 plain, 18066 yellow, 18275 none, 18465 yellow, 18675 none, 19074 none, 19267 yellow,
    19467 yellow, 19675 yellow, 19873 none`)],
  [...climb<KerbType>(`294 none, 3300 none, 3558 plain, 3798 none, 7501 none, 7699 plain, 7897 none, 9799 none, 10297 plain, 10741 none`, "DU"),
  ...loop<KerbType>(`17866 none, 18066 plain, 18275 none, 19267 none, 19467 yellow, 19675 none, 20271 none, 20460 yellow, 20657 none,
    22052 none, 22251 yellow, 22441 yellow, 22650 none, 22850 none, 23049 yellow`)],
);

export const DIVIDERS: readonly Span<DividerType>[] = exact(
  climb<DividerType>(`96 strip, 294 hedge, 606 concrete, 1353 concrete, 1602 concrete, 1800 concrete, 1845 posts, 2100 posts, 2304 planter,
    2598 rail, 2766 strip, 3108 concrete, 3600 concrete, 3798 stone, 4098 hedge, 4296 hedge, 4596 concrete, 5106 strip,
    5292 concrete, 5796 concrete, 5844 hedge, 6102 hedge, 6300 planter, 6600 strip, 6798 strip, 7099 stone, 7303 hedge,
    8299 hedge, 8497 none, 9097 none, 9307 strip, 9799 concrete, 10053 posts, 10303 planter, 10557 concrete, 10795 rail,
    11052 hedge`, "UD"),
  [300, 500, "none"], [8900, 9100, "none"], [11300, 11600, "none"], [11600, 11800, "hedge"], [11800, 12560, "none"],
  [12560, 12830, "hedge*"], [12830, 12900, "none"], [12900, CLIMB_LENGTH, "planter"],
);

/** The edges of the two ways where land lies between them and they differ from the divider's type. */
export const INNER: readonly { from: number; to: number; way: "up" | "down"; type: DividerType; assumed?: true }[] = [
  // U0.60 saw concrete here, painted through the bend, so the stone begins after it.
  { from: 750, to: 1100, way: "up", type: "stone", assumed: true },
  { from: 1100, to: 1230, way: "up", type: "stone" },
  { from: 1230, to: 1416, way: "up", type: "concrete" },
  { from: 620, to: 1416, way: "down", type: "stone" },
  { from: 2450, to: 2682, way: "up", type: "rail" },
  { from: 2450, to: 2682, way: "down", type: "stone", assumed: true },
  { from: 3698, to: 3912, way: "up", type: "rail" },
  { from: 3698, to: 3912, way: "down", type: "stone" },
];

/** Concrete between the ways that the survey saw yellow and black where the road turns too gently for the rule of tight bends in climb/road.mjs. Their ends are guessed. */
export const PAINTED: readonly { from: number; to: number; source: string; assumed?: true }[] = [
  { from: 650, to: 670, source: "U0.60", assumed: true },
  { from: 3560, to: 3660, source: "U3.60", assumed: true },
  { from: 4770, to: 4830, source: "D4.80", assumed: true },
];
export const paintedAt = (at: number) => PAINTED.some(({ from, to }) => at >= from && at < to);

/** A bank wherever nothing else was seen. The anchored slopes are measured; the ends of the others are guessed. */
const slopes = (...over: [from: number, to: number, type: SlopeType][]) => {
  const bank: Span<SlopeType>[] = [{ from: 0, to: CLIMB_LENGTH, type: "bank" }, { from: CLIMB_LENGTH, to: ROUTE_LENGTH, type: "bank" }];
  return exact(bank, ...over.map(([from, to, type]): [number, number, string] => [from, to, type === "anchored" ? type : `${type}*`]));
};
export const SLOPES: readonly Row<SlopeType>[] = sided(
  slopes([1980, 2220, "rock"], [2900, 3040, "anchored"], [7950, 8050, "tall"], [20960, 21150, "rock"], [21760, 21950, "rock"]),
  slopes([14600, 14780, "rock"], [20100, 20200, "anchored"], [20760, 20950, "rock"], [22160, 22540, "tall"]),
);

/** Twin lamps on the climb's divider, single where there is none and round the loop. Assumed except near a stop that records a lamp. */
function lamps() {
  let rows: Span<LampType>[] = [
    ...DIVIDERS.map(({ from, to, type }): Span<LampType> => ({ from, to, type: type === "none" ? "single" : "twin", assumed: true })),
    { from: CLIMB_LENGTH, to: ROUTE_LENGTH, type: "single", assumed: true },
  ];
  for (const { name, at } of STOPS) if (!UNLIT.includes(name)) rows = cut(rows, at - LIT, at + LIT, { assumed: undefined, source: name });
  return join(rows);
}
/** Recorded only: stage 1 moves no lamp. */
export const LAMPS: readonly Row<LampType>[] = sided(lamps(), lamps());

/** Openings the survey saw, for stage 2. Not drawn. */
export const OPENINGS: readonly number[] = [3357, 5796, 10300];

/** The row a metre falls in; before the route the first, past its end the last. */
const rowAt = <R extends { to: number }>(rows: readonly R[], at: number) => rows.find(row => at < row.to) ?? rows[rows.length - 1];
function sides<T>(rows: readonly Row<T>[]) {
  const left = rows.filter(row => row.side === 1), right = rows.filter(row => row.side === -1);
  return (at: number, side: Side): T => rowAt(side === 1 ? left : right, at).type;
}

/** The real type at a route metre. */
export const edgeAt = sides(EDGES);
export const kerbTypeAt = sides(KERBS);
export const slopeAt = sides(SLOPES);
export const lampAt = sides(LAMPS);
/** The climb only: nothing divides the one-way loop. */
export const dividerAt = (at: number): DividerType => at < CLIMB_LENGTH ? rowAt(DIVIDERS, at).type : "none";
/** Where land lies between the ways. */
export const innerAt = (at: number, way: "up" | "down"): DividerType =>
  INNER.find(row => row.way === way && at >= row.from && at < row.to)?.type ?? dividerAt(at);

/** Places whose road or buildings differ too much from the real ones to dress before stage 2. */
export const HELD: readonly (readonly [from: number, to: number])[] = [[800, 1150], [2750, 3000], [5050, 5100], [6350, 6500], [8300, 8800], [10700, 10900]];
const held = (at: number) => HELD.some(([from, to]) => at >= from && at < to);

/** What stage 1 draws: "today" where the look waits for stage 2. */
export const drawnEdge = (at: number, side: Side): EdgeType | "today" => side === -1 && held(at) ? "today" : edgeAt(at, side);
export const drawnKerb = (at: number, side: Side): KerbType | "today" => side === -1 && held(at) ? "today" : kerbTypeAt(at, side);
export function drawnDivider(at: number, way?: "up" | "down"): DividerType | "today" {
  const type = way ? innerAt(at, way) : dividerAt(at);
  return held(at) || type === "none" || type === "posts" ? "today" : type;
}
