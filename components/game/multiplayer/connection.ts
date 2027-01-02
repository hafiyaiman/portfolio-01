import { receivePacks } from "../packs/usePackStore.ts";
import { Quaternion, Vector3 } from "three";
import { decodeBuild, encodeBuild } from "../garage/buildCode.ts";
import { useGarageStore } from "../garage/useGarageStore.ts";
import { raceToResume, receiveRace } from "../race/useRaceStore.ts";
import { hearRoomScore } from "../scores/useScoreStore.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { useStage } from "../ui/stageStore.ts";
import { EMOTE_COOLDOWN_MS, EMOTE_DISPLAY_MS, type EmoteId } from "./emotes.ts";
import { localCar, stopLocalCar } from "./localCar.ts";
import {
  cleanName, CLOSE, decodeState, encodeState, isRoomCode, newId, newRoomCode, parseServerMessage, PROTOCOL,
  type CarState, type ClientMessage, type Player, type ServerMessage, type Status,
} from "./protocol.ts";
import { decodeTandem, type TandemMessage } from "../tandem/tandemMessages.ts";
import type { RaceRequest } from "./raceMessages.ts";
import { newPose, RemoteTrack, type Pose } from "./remoteTrack.ts";
import { isKey } from "./scoreMessages.ts";
import { ServerClock } from "./serverClock.ts";
import { useRoomStore, type RoomStatus } from "./useRoomStore.ts";
import { FIRST_UNIT, type ChaseRequest } from "../chase/chaseMessages.ts";
import { decodeUnits } from "../chase/chasePackets.ts";
import { unitPlayer } from "../chase/chaseCars.ts";
import { receiveChaseView, receiveCorrection, receiveImpact, useChaseStore } from "../chase/useChaseStore.ts";

export type Remote = { player: Player; track: RemoteTrack; pose: Pose; drawn: boolean };

/** The other cars, by slot. Changes many times a second, so it is never React state. */
export const remotes = new Map<number, Remote>();
/** Where the camera is, for sound. Written by RemoteCars. */
export const listener = { position: new Vector3(), rotation: new Quaternion() };
export const serverClock = new ServerClock();

/** Replaced in tests. */
export const net = {
  open: (url: string): WebSocket => new WebSocket(url),
  now: () => performance.now(),
};

/** Set by tandem/tandemControl.ts, which reads the same packets as everyone. */
export const packets: { tandem?: (message: TandemMessage) => void; sent?: (state: CarState) => void; heard?: (state: CarState) => void } = {};

const NAME_KEY = "genting_drift_name", TOKEN_KEY = "genting_drift_token", PLAYER_KEY = "genting_drift_player";
const RETRY_MS = [1000, 2000, 4000, 8000];
const FIRST_TRIES = 3;
const PING_EVERY_MS = 10_000, PONG_WITHIN_MS = 5000, WELCOME_WITHIN_MS = 8000;
/** Bytes that may wait in the socket. More means the network has stalled. */
const MOST_WAITING = 256;
/** The server hears of a new car only so often, and whoever turns through them on Home is quicker. */
const PICKED_AFTER_MS = 1000;

let socket: WebSocket | null = null;
let failures = 0;
let wasJoined = false;
/** Name and build as the server last heard them. */
let told = "";
let shown = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let welcomeTimer: ReturnType<typeof setTimeout> | undefined;
let pongTimer: ReturnType<typeof setTimeout> | undefined;
let pingTimer: ReturnType<typeof setInterval> | undefined;
let profileTimer: ReturnType<typeof setTimeout> | undefined;
let burst: ReturnType<typeof setTimeout>[] = [];
let stopWatching: (() => void) | null = null;
const packet = encodeState(localCar.state);

const set = useRoomStore.setState, get = useRoomStore.getState;

/** Runs realtime/worker.ts, which lists the sites that may connect. */
const LIVE_SERVER = "wss://genting-rooms.hafiyai00.workers.dev";

function serverUrl(): string {
  const url = process.env.NEXT_PUBLIC_GENTING_ROOMS_URL;
  if (url) return url.replace(/\/+$/, "");
  return process.env.NODE_ENV === "development" ? `ws://${window.location.hostname}:8787` : LIVE_SERVER;
}

/** The leaderboards, on the same server as the rooms. */
export const scoresUrl = () => `${serverUrl().replace(/^ws/, "http")}/scores`;
export const weatherUrl = () => `${serverUrl().replace(/^ws/, "http")}/weather`;

function read(storage: () => Storage, key: string) {
  try { return storage().getItem(key); } catch { return null; }
}
function write(storage: () => Storage, key: string, value: string) {
  try { storage().setItem(key, value); } catch { /* Kept for this visit only. */ }
}

let token: string | null = null;
/** Lets a reload take its own seat back. Never shown to other players. */
function ownToken() {
  token ??= read(() => sessionStorage, TOKEN_KEY);
  if (!token) {
    token = newId() + newId();
    write(() => sessionStorage, TOKEN_KEY, token);
  }
  return token;
}

let playerKey: string | null = null;
/** Who this is on the leaderboards. Only the server ever sees it: whoever knows it can drive as this player. */
export function ownKey(): string {
  playerKey ??= read(() => localStorage, PLAYER_KEY);
  if (!isKey(playerKey)) {
    playerKey = newId() + newId();
    write(() => localStorage, PLAYER_KEY, playerKey);
  }
  return playerKey;
}

export function loadName() {
  const name = cleanName(read(() => localStorage, NAME_KEY) ?? "") || `Driver ${1000 + Math.floor(Math.random() * 9000)}`;
  write(() => localStorage, NAME_KEY, name);
  set({ name });
}

/** An empty name keeps the old one. Returns the name in use. */
export function setName(value: string): string {
  const name = cleanName(value);
  if (!name || name === get().name) return get().name;
  write(() => localStorage, NAME_KEY, name);
  set({ name });
  sendProfile();
  return name;
}


function say(message: ClientMessage) {
  if (socket?.readyState === 1) socket.send(JSON.stringify(message));
}

let emoteSequence = 0;
const emoteTimers = new Map<number, ReturnType<typeof setTimeout>>();
let emoteCooldown: ReturnType<typeof setTimeout> | undefined;

function clearCarEmote(slot: number) {
  clearTimeout(emoteTimers.get(slot));
  if (!emoteTimers.delete(slot)) return;
  const carEmotes = { ...get().carEmotes };
  delete carEmotes[slot];
  set({ carEmotes });
}

function showEmote(slot: number, id: EmoteId, name: string) {
  clearTimeout(emoteTimers.get(slot));
  set(({ carEmotes }) => ({ carEmotes: { ...carEmotes, [slot]: { id, name, sequence: ++emoteSequence } } }));
  emoteTimers.set(slot, setTimeout(() => clearCarEmote(slot), EMOTE_DISPLAY_MS));
}

export function sendEmote(id: EmoteId) {
  const room = get(), now = net.now();
  if (room.status !== "joined" || room.slot === null || !room.emotes || now < room.nextEmote || socket?.readyState !== 1) return false;
  say({ t: "emote", id });
  clearTimeout(emoteCooldown);
  set({ nextEmote: now + EMOTE_COOLDOWN_MS });
  emoteCooldown = setTimeout(() => set({ nextEmote: 0 }), EMOTE_COOLDOWN_MS);
  showEmote(room.slot, id, "You");
  return true;
}
/** The car first, which may have changed just now. The server closes a connection that asks before its welcome, also while coming back. */
export function sendRace(message: RaceRequest) {
  if (get().status !== "joined") return;
  sendProfile();
  say(message);
}
export function sendChase(message: ChaseRequest) {
  if (get().status !== "joined" || !get().chases) return;
  say(message);
}

function readUnits(data: ArrayBuffer) {
  const states = decodeUnits(data);
  if (!states || useChaseStore.getState().view?.phase !== "running") return false;
  const slots = new Set(states.map(state => state.slot));
  for (const slot of remotes.keys()) if (slot >= FIRST_UNIT && !slots.has(slot)) remotes.delete(slot);
  for (const state of states) {
    if (!remotes.has(state.slot)) addPlayer(unitPlayer(state.slot));
    remotes.get(state.slot)?.track.push(state);
  }
  const units = useChaseStore.getState().units;
  if (units.length !== slots.size || units.some(({ slot }) => !slots.has(slot)))
    useChaseStore.setState({ units: states.map(({ slot }) => remotes.get(slot)!.player) });
  return true;
}

function clearUnits() {
  for (const slot of remotes.keys()) if (slot >= FIRST_UNIT) remotes.delete(slot);
  if (useChaseStore.getState().units.length) useChaseStore.setState({ units: [] });
}

const ownPlate = () => {
  const { plate } = useGarageStore.getState().build;
  return plate ? { plate } : {};
};
const profile = () => {
  const { build } = useGarageStore.getState();
  return { name: get().name, build: encodeBuild(build), setup: build.setups[build.car], ...ownPlate() };
};

function sendProfile() {
  clearTimeout(profileTimer);
  if (get().status !== "joined" || told === JSON.stringify(profile())) return;
  told = JSON.stringify(profile());
  say({ t: "profile", ...profile() });
}

export function localStatus(): Status {
  // Friends read "In the menus".
  if (useGarageStore.getState().open || useStage.getState().stage === "start") return "workshop";
  if (document.hidden) return "away";
  return useGameStore.getState().paused ? "paused" : "driving";
}

export function sendState(state: CarState) {
  if (!socket || socket.readyState !== 1 || get().status !== "joined" || !serverClock.ready) return;
  // Any other status is sent only once, so it always goes.
  if (state.status === "driving" && socket.bufferedAmount > MOST_WAITING) return;
  socket.send(encodeState(state, packet));
  // As the others read it: rounded.
  const read = packets.sent && decodeState(packet);
  if (read) packets.sent!(read);
}

/** Passed on by the server to everyone else in the room. */
export function sendBytes(data: ArrayBuffer) {
  if (socket?.readyState === 1 && get().status === "joined") socket.send(data);
}

/** Sends a car that stands still, since no frame will. A driving one is sent by StateSender. */
function showCar() {
  if (!localCar.ready || !serverClock.ready || get().status !== "joined" || localStatus() === "driving") return;
  const { state } = localCar;
  state.status = localStatus();
  stopLocalCar();
  state.time = serverClock.now(net.now());
  shown = true;
  sendState(state);
}

/** The car may be ready only after the room is, while the menu is open. */
export function showIfNew() {
  if (!shown) showCar();
}

function ping() {
  if (socket?.readyState !== 1) return;
  say({ t: "ping", at: net.now() });
  // Browsers can keep a dead socket open for minutes.
  pongTimer ??= setTimeout(lost, PONG_WITHIN_MS);
}
function pingBurst() {
  burst.forEach(clearTimeout);
  burst = [0, 200, 400, 600, 800].map(ms => setTimeout(ping, ms));
}

function addPlayer(player: Player) {
  const known = remotes.get(player.slot);
  if (known) known.player = player;
  else remotes.set(player.slot, { player, track: new RemoteTrack(player.slot >= FIRST_UNIT), pose: newPose(), drawn: false });
}

function receive(message: ServerMessage) {
  if (message.t === "pong") {
    clearTimeout(pongTimer);
    pongTimer = undefined;
    const now = net.now();
    serverClock.addSample(message.at, now, message.server);
    const elapsed = now - message.at;
    if (get().status === "joined" && elapsed >= 0 && elapsed <= PONG_WITHIN_MS) {
      const pingMs = Math.round(elapsed);
      if (pingMs !== get().pingMs) set({ pingMs });
    }
    showIfNew();
  } else if (message.t === "welcome") {
    clearTimeout(welcomeTimer);
    failures = 0;
    wasJoined = true;
    remotes.clear();
    message.players.forEach(addPlayer);
    set({ status: "joined", slot: message.slot, players: message.players, news: "You joined the room.", emotes: message.emotes === true, chases: message.chases === true, classes: message.classes === true });
    receiveRace(message.race, true);
    sendProfile();
    showIfNew();
  } else if (message.t === "chase") {
    receiveChaseView(message.chase, get().slot, net.now());
    if (message.chase?.phase !== "running") clearUnits();
  } else if (message.t === "chase-impact") {
    receiveImpact(message);
  } else if (message.t === "chase-correct") {
    receiveCorrection(message);
  } else if (message.t === "race") {
    receiveRace(message.race);
  } else if (message.t === "packs") {
    receivePacks(message.packs);
  } else if (message.t === "scored") {
    hearRoomScore(message.race, message.news);
  } else if (message.t === "emote") {
    const player = remotes.get(message.slot)?.player;
    if (player && get().status === "joined") showEmote(message.slot, message.id, player.name);
  } else if (message.t === "leave") {
    const gone = remotes.get(message.slot);
    remotes.delete(message.slot);
    clearCarEmote(message.slot);
    set(({ players }) => ({ players: players.filter(({ slot }) => slot !== message.slot), ...(gone && { news: `${gone.player.name} left.` }) }));
  } else {
    const { player } = message;
    if (message.t === "join") {
      remotes.delete(player.slot);
      clearCarEmote(player.slot);
    }
    addPlayer(player);
    set(({ players }) => ({
      players: [...players.filter(({ slot }) => slot !== player.slot), player].sort((a, b) => a.slot - b.slot),
      ...(message.t === "join" && { news: `${player.name} joined.` }),
    }));
    // The server keeps no positions, so everyone shows a newcomer their own.
    if (message.t === "join") showCar();
  }
}

function dropSocket(code?: number) {
  const old = socket;
  socket = null;
  clearTimeout(welcomeTimer);
  emoteTimers.forEach(timer => clearTimeout(timer));
  emoteTimers.clear();
  clearTimeout(emoteCooldown);
  clearTimeout(pongTimer);
  pongTimer = undefined;
  burst.forEach(clearTimeout);
  burst = [];
  remotes.clear();
  clearUnits();
  shown = false;
  if (!old) return;
  old.onopen = old.onmessage = old.onclose = old.onerror = null;
  try { old.close(code); } catch { /* It never opened. */ }
}

const REFUSED: Record<number, RoomStatus> = {
  [CLOSE.full]: "full", [CLOSE.version]: "outdated", [CLOSE.invalid]: "outdated", [CLOSE.replaced]: "replaced",
  [CLOSE.busy]: "busy", [CLOSE.daily]: "daily",
};

function end(status: RoomStatus) {
  dropSocket(1000);
  clearTimeout(retryTimer);
  clearInterval(pingTimer);
  clearTimeout(profileTimer);
  stopWatching?.();
  stopWatching = null;
  failures = 0;
  wasJoined = false;
  set({ status, slot: null, pingMs: null, players: [], emotes: false, chases: false, classes: false, nextEmote: 0, carEmotes: {} });
  receiveRace(null);
  useChaseStore.setState({ view: null, dismissed: null, scene: null });
}

function lost() {
  dropSocket();
  failures++;
  if (!wasJoined && failures >= FIRST_TRIES) return end("unavailable");
  set({ status: wasJoined ? "reconnecting" : "connecting", pingMs: null, players: [], emotes: false, chases: false, classes: false, nextEmote: 0, carEmotes: {}, ...(wasJoined && failures === 1 && { news: "Connection lost. Reconnecting." }) });
  clearTimeout(retryTimer);
  retryTimer = setTimeout(connect, RETRY_MS[Math.min(failures, RETRY_MS.length) - 1] * (0.8 + Math.random() * 0.4));
}

function connect() {
  clearTimeout(retryTimer);
  const { code } = get();
  if (!code) return end("unavailable");
  let opened: WebSocket;
  try { opened = net.open(`${serverUrl()}/room/${code}`); } catch { return end("unavailable"); }
  socket = opened;
  opened.binaryType = "arraybuffer";
  welcomeTimer = setTimeout(lost, WELCOME_WITHIN_MS);
  opened.onopen = () => {
    serverClock.reset();
    told = JSON.stringify(profile());
    say({ t: "hello", v: PROTOCOL, token: ownToken(), ...profile(), race: raceToResume(), key: ownKey(), wet: true, packs: true, classes: true });
    ping();
    pingBurst();
  };
  opened.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
    if (typeof data === "string") {
      const message = parseServerMessage(data);
      if (message) receive(message);
      return;
    }
    const state = decodeState(data);
    if (state) {
      remotes.get(state.slot)?.track.push(state);
      packets.heard?.(state);
      return;
    }
    if (useChaseStore.getState().view?.phase === "running" && readUnits(data)) return;
    const word = decodeTandem(data);
    if (word) packets.tandem?.(word);
  };
  opened.onclose = ({ code: reason }) => {
    if (REFUSED[reason]) end(REFUSED[reason]);
    else lost();
  };
}

/** Pausing, hiding the tab, Home and the workshop stop the frames, so they are reported from here. */
function watch() {
  let status = localStatus();
  let build = useGarageStore.getState().build;
  const check = () => {
    const now = localStatus();
    if (now === status) return;
    status = now;
    if (now !== "driving") showCar();
    // The clock may have stood still meanwhile.
    else pingBurst();
  };
  const garage = () => {
    const next = useGarageStore.getState().build;
    if (next !== build) {
      build = next;
      if (useStage.getState().stage === "start") {
        clearTimeout(profileTimer);
        profileTimer = setTimeout(sendProfile, PICKED_AFTER_MS);
      } else sendProfile();
    }
    check();
  };
  const stage = () => {
    if (useStage.getState().stage === "drive") sendProfile();
    check();
  };
  const offline = () => { if (socket) lost(); };
  const online = () => { if (!socket && get().status === "reconnecting") connect(); };
  const visible = () => {
    check();
    if (!document.hidden) pingBurst();
  };
  const unsubscribe = [useGameStore.subscribe(check), useGarageStore.subscribe(garage), useStage.subscribe(stage)];
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("offline", offline);
  window.addEventListener("online", online);
  return () => {
    unsubscribe.forEach(stop => stop());
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("offline", offline);
    window.removeEventListener("online", online);
  };
}

function writeAddress(code: string | null) {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set("room", code);
  else url.searchParams.delete("room");
  history.replaceState(history.state, "", url);
}

export function joinRoom(code: string) {
  end("connecting");
  set({ code, news: "" });
  writeAddress(code);
  stopWatching = watch();
  pingTimer = setInterval(() => { if (localStatus() === "driving") ping(); }, PING_EVERY_MS);
  connect();
}

export const createRoom = () => joinRoom(newRoomCode());

/** Also ends an invitation. */
export function leaveRoom() {
  end("solo");
  set({ code: null, news: "" });
  writeAddress(null);
}

/** For leaving the page. The address keeps the room, so Back finds it again. */
export function disconnect() {
  end("solo");
  set({ code: null, news: "" });
}

/** True when the address asks for a room. Joining waits for the player. */
export function openInvite(): boolean {
  const code = new URL(window.location.href).searchParams.get("room");
  if (code === null) return false;
  set(isRoomCode(code) ? { status: "invited", code } : { status: "badlink", code: null });
  return true;
}

export const buildOf = (player: Player) => {
  const build = decodeBuild(player.build);
  return { ...build, setups: player.setup ? { ...build.setups, [build.car]: player.setup } : build.setups, plate: player.plate ?? "" };
};
