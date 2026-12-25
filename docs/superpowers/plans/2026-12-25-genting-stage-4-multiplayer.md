# Genting Stage 4: Multiplayer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development or superpowers:executing-plans, task by task, test first. Steps use checkbox (`- [ ]`) syntax. Do not commit; the user has not asked for commits. End each task with its checks instead.

**Goal:** Up to eight friends open a link and drift together on the Genting route in real time.

**Architecture:** Each browser simulates its own car and sends a 48-byte state packet 15 times a second. A Cloudflare Durable Object per room stamps the sender's slot on it and passes it on. Receivers keep a short history per car and draw it from plain `useFrame` code, with no physics bodies, so remote cars keep moving while the local menu is open.

**Tech Stack:** Next.js 16, React 19, React Three Fiber 9, Three 0.182, Rapier, Zustand 5, Node 22 tests. Server: Cloudflare Workers, SQLite-backed Durable Objects, wrangler 4. No new dependency in the game itself.

**Spec:** `docs/superpowers/specs/2026-12-25-genting-multiplayer-design.md`

## Before starting

- The user commits the current game work. Much of it is untracked (`mergeCar.ts`, `silvia-drive-low.glb`, `public/maps/genting/world`), so a branch or worktree made from HEAD would not contain it.
- Tasks 1-7 need no account. Task 8 needs the user's Cloudflare login and a hosting environment variable.

## Global Constraints

- Paths are relative to `components/game/` unless they start with `realtime/`, `app/` or `docs/`.
- Solo play behaves and costs as before when no room is joined.
- 8 players per room. 15 packets a second while moving, 2 while parked, none while paused, hidden or in the workshop.
- Allowance for seven remote cars in view: 40 draw calls and 0.34M triangles over the solo budgets. Potato draws the nearest four.
- No `useFrame` priority above 0: it turns off automatic drawing.
- Never use `clock.elapsedTime` or summed `delta` as network time. Use `performance.now()`.
- Never write remote state to `useGameStore`: the HUD and audio read all of it.
- No real lights on remote cars: each change in light count recompiles every lit material.
- Body origin is 0.47 m above the tyre contact. +Z is forward, **+X is the driver's left**. Wheel order FL, FR, RL, RR.
- Tested modules import local files with `.ts` and contain no JSX. Tests: `node --experimental-strip-types --test <files>`. Also `npx tsc --noEmit` and `npx eslint components/game scripts realtime`.
- Read `node_modules/next/dist/docs/` before changing Next code. No emoji. Few comments. Pointer targets at least 44 px.

## Review Focus

- A player opens the workshop, hides the tab or loses Wi-Fi while drifting: others see the car stop or vanish, never sail off the road. (Tasks 2, 3, 5)
- Someone reloads the page in a full room: they get their place back instead of "room full". (Task 4)
- Two friends with the same name, or the same car build: both show, in the menu and on the road. (Tasks 6, 7)
- Typing a name containing W, A, S, D, R or a space: letters go into the field, and the car does not move or reset. (Task 7)
- Teleporting far away with another start point selected in the menu: you arrive at the friend, your score is kept and the run does not restart. (Task 9)

## Decisions

- **Time.** Packets carry the server's clock. Each client estimates it from ping and pong, keeping the sample with the shortest round trip. Receivers then know a packet's true age, so close cars can be predicted to the present. Uneven routes leave a smooth, steady offset along the road of speed times clock error, about 0.4 m at 20 m/s for 20 ms. That is accepted; the test tolerances assume a perfect clock.
- **Status, not heartbeat.** Hidden tabs throttle timers, so a pausing player sends one last packet and goes quiet. When someone joins, every client answers with its current packet, so the server need not store any.
- **The local car stays frozen in the menu.** Running physics alone while `paused` is set would drop the car: the controller skips suspension but gravity continues.
- **Own reconnect code.** About 60 lines over the browser's `WebSocket`. A library would change both lockfiles, and the installed pnpm version does not match the one the README asks for.

## Interfaces

`multiplayer/protocol.ts` (pure; imported by the game and the server)
```ts
export const PROTOCOL = 1, MAX_PLAYERS = 8, STATE_BYTES = 48;
export type Status = "driving" | "paused" | "workshop" | "away";   // wire order 0..3
export type CarState = {
  slot: number; status: Status; braking: boolean; reversing: boolean; handbrake: boolean;
  teleport: number;            // 0..255, changes when the car jumps
  time: number;                // server ms, unsigned 32 bit
  position: [number, number, number]; rotation: [number, number, number, number];
  velocity: [number, number, number]; spin: [number, number, number];   // m/s, rad/s, world
  steer: number; contacts: number;        // rad; bit per wheel
  rpm: number; throttle: number; rearOmega: number;
  routeDistance: number | null;           // metres from Sempah
};
export function encodeState(state: CarState, into?: ArrayBuffer): ArrayBuffer;
export function decodeState(data: ArrayBuffer): CarState | null;       // null for anything invalid
export type Player = { slot: number; name: string; build: string };
export type ClientMessage =
  | { t: "hello"; v: number; token: string; name: string; build: string }
  | { t: "profile"; name: string; build: string } | { t: "ping"; at: number };
export type ServerMessage =
  | { t: "welcome"; slot: number; players: Player[] } | { t: "join" | "profile"; player: Player }
  | { t: "leave"; slot: number } | { t: "pong"; at: number; server: number };
export function parseClientMessage(text: string): ClientMessage | null;
export function parseServerMessage(text: string): ServerMessage | null;
export function cleanName(name: string): string;                       // "" when nothing is left
export function newRoomCode(): string;  export function isRoomCode(value: unknown): value is string;
export const CLOSE = { full: 4001, version: 4002, invalid: 4003, replaced: 4004, tooFast: 4008 } as const;
```
Little-endian layout: 0 version, 1 slot, 2 flags (bits 0-2 braking, reversing, handbrake; 3-4 status), 3 teleport, 4 time u32, 8 position f32x3, 20 rotation i16x4 (/32767), 28 velocity i16x3 (cm/s), 34 spin i16x3 (mrad/s), 40 steer i8 (/100), 41 contacts, 42 rpm u8 (x40), 43 throttle u8 (/255), 44 rearOmega i16 (/100), 46 routeDistance u16 (half metres, rounded down, 65535 = unknown). Values are clamped, never wrapped.

`garage/buildCode.ts`
```ts
export function encodeBuild(build: Build): string;   // "1" + 8 option digits + 1 paint digit
export function decodeBuild(code: string): Build;    // through validateBuild; unknown gives DEFAULT_BUILD
```
`multiplayer/serverClock.ts`
```ts
export class ServerClock { addSample(sentAt: number, receivedAt: number, server: number): void; now(local: number): number; reset(): void; readonly ready: boolean; readonly rtt: number }
export const since: (later: number, earlier: number) => number;         // (later - earlier) | 0, survives the u32 wrap
```
`multiplayer/remoteTrack.ts`
```ts
export type Pose = { position: Vector3; rotation: Quaternion; velocity: Vector3; spin: Vector3 };
export class RemoteTrack {
  latest: CarState | null;  jumps: number;                              // jumps counts discontinuities, for effects
  push(state: CarState): void;
  sample(serverNow: number, distance: number, dt: number, out: Pose): boolean;  // false: nothing to draw
}
```
`multiplayer/localCar.ts`
```ts
export const localCar: { state: CarState; ready: boolean; held: boolean };  // written by CarController
export class SendClock { due(now: number, state: CarState): boolean }   // driving only: 15 Hz, 2 Hz parked, at once on a teleport, never above 30 Hz
```
`multiplayer/useRoomStore.ts`
```ts
export type RoomStatus = "solo" | "invited" | "connecting" | "joined" | "reconnecting" | "full" | "replaced" | "outdated" | "unavailable";
// { status, code: string | null, slot: number | null, name: string, players: Player[] }   players excludes you
export const inRoom: (status: RoomStatus) => boolean;                   // joined or reconnecting
```
`multiplayer/connection.ts`
```ts
export const remotes: Map<number, { player: Player; track: RemoteTrack; pose: Pose; drawn: boolean }>;   // never React state
export const listener: { position: Vector3; rotation: Quaternion };      // the camera, for sound
export const serverClock: ServerClock;
export function createRoom(): void; export function joinRoom(code: string): void; export function leaveRoom(): void;
export function setProfile(name: string, build: Build): void;
export function sendState(state: CarState): void;                       // dropped unless the socket is open and has at most 256 bytes waiting
```
`multiplayer/remoteModel.ts`
```ts
export type RemoteBody = { meshes: { paint: Mesh; trim: Mesh; glass: Mesh; lamps: Mesh }; setLamps(braking: boolean, reversing: boolean): void; setGhost(on: boolean): void; dispose(): void };
export function buildRemoteBody(scene: Object3D, build: Build): RemoteBody;
```
`multiplayer/remoteFx.ts`: `updateCarFx(fx: CarFx, pose: Pose, state: CarState): void`
`effects/carFx.ts`
```ts
export type WheelFx = Pick<Wheel, "contact" | "load" | "slip" | "omega" | "point" | "normal" | "velocity" | "forward" | "right">;
export type CarFx = { grounded: number; forwardSpeed: number; wheels: WheelFx[] };
export function smokes(car: CarFx, index: number): boolean;  export function skidIntensity(wheel: WheelFx): number;
```
`physics/placeCar.ts`: `placeCar(distance: number, speed: number, direction?: 1 | -1, jump?: boolean): void`, moved out of `PerfProbe.tsx`. `movedCar.place` in `physics/carBody.ts` gains `jump: boolean`.

`RemoteCars` is the only caller of `track.sample()`, once per car per frame, also for cars it does not draw, because each call moves the delay and correction on. It writes `pose`, `drawn` and `listener`; effects and sound only read them. The map reads `track.latest`.

## Milestone A: see each other move (tasks 1-7)

- [ ] **1. Messages.** Create `multiplayer/protocol.ts`, `garage/buildCode.ts` and tests beside them.
  - Tests: a state survives encode and decode within 1 cm/s, 0.001 rad/s, 0.01 rad steer, 40 rpm and 0.5 m of route; position x -6469.25 survives to 1 mm; route distance `ROUTE_LENGTH - 0.01` survives; speed 400 m/s clamps to 327.67; wrong length, wrong version, NaN position, zero quaternion and route distance beyond `ROUTE_LENGTH` (23,390.86, repeated as a constant so the server does not bundle the route) decode to null; the returned quaternion is normalised.
  - Tests: `cleanName("  a\u202Eb\n")` is `"ab"`; 16 characters at most, counted by code point; `newRoomCode()` is 12 characters of `abcdefghijkmnpqrstuvwxyz23456789`, made with `crypto.getRandomValues` (`randomUUID` is missing on plain-http LAN addresses); messages over 512 characters, or with unknown types, parse to null.
  - Tests: every option of every category and paint survives `encodeBuild` and `decodeBuild`; "garbage" gives `DEFAULT_BUILD`.

- [ ] **2. Time and motion.** Create `multiplayer/serverClock.ts`, `multiplayer/remoteTrack.ts` and tests.
  - Clock: offset is `server - (sentAt + receivedAt) / 2` of the sample with the lowest round trip among the last 8. After the first value, `now()` moves towards a new offset by at most 50 ms per second and never runs backwards; differences over 500 ms apply at once. A sample that differs by more than half of both round trips plus 50 ms proves the clock jumped, for example after sleep: drop the older ones.
  - `push`: the socket keeps order, so a packet with another status or teleport is always accepted, taking the latest time if its own is not newer. Otherwise ignore packets not newer than the latest. Keep 12. A changed `teleport` clears history, clears the correction and adds one to `jumps`.
  - `sample`: draw time is `serverNow - delay`. Delay is 150 ms beyond 60 m and 0 within 20 m, linear between, changing by at most 50 ms per second. Between two packets: cubic Hermite on position and velocity, slerp on rotation. After the newest: `p + v*t + a*t*t/2` and rotation by `spin*t`, with `a` from the last two packets' velocities, limited to 15 m/s², and `t` limited to 400 ms.
  - Correction: when a packet changes the prediction, the new correction is (old prediction + what is left of the old correction) - new prediction, both at the same draw time in the next `sample`. Fade it with a 120 ms time constant. Above 5 m, snap.
  - A driving car silent for 3 s returns false. A paused one is drawn at its last position without prediction. Workshop and away return false.
  - Tests: a car on a 40 m circle at 20 m/s (1 g), sent at 15 Hz with 60 ms transit and 0-30 ms jitter, sampled at 144 Hz from 10 m away: within 5 cm of the true present position, and no frame-to-frame step off by more than 5 mm. The same from 100 m away against the position 150 ms earlier. With one 200 ms stall: within 0.35 m and 5 cm.
  - Tests: a flick (yaw rate from +2 to -2 rad/s in 0.6 s at 20 m/s): within 0.2 m, 10 degrees and 2 cm per step. A teleport never draws a point between the two places; after silence the car moves no further than 400 ms of travel; paused and away with the same time end as away; the u32 wrap causes no jump.
  - Clock tests: a 15 ms better sample moves no car by more than 1 cm in a frame at 20 m/s; after `performance.now()` stood still for 10 minutes, five pings give the right time.

- [ ] **3. Read the local car.** Create `multiplayer/localCar.ts`, `physics/placeCar.ts` and tests; modify `physics/CarController.tsx`, `physics/carBody.ts`, `graphics/PerfProbe.tsx`, `garage/useGarageStore.ts` (import `./catalog.ts`, so Node tests can load it).
  - In a new `useAfterPhysicsStep`, copy the body pose and velocities plus `v.steer`, contacts, `v.rpm`, `v.wheels[2].omega`, into `localCar.state` without allocating objects of our own. Throttle, braking, handbrake, gear and `tracker.distance` are stashed by the before-step hook.
  - On mount, fill the state from the body with zero motion and set `ready`, so an invited player who has not driven yet has a position.
  - `time` is the moment of the pose, not of sending: send the interpolated pose of the car's group, stamped frame time minus one physics step. Take the frame time once per frame for sending and sampling.
  - `localCar.held` is true on steps where `hold.current.step` returned true; the hook then zeroes velocity, spin, throttle, rear omega and contacts. Physics does not step while paused, so for every status except driving the subscription in task 5 zeroes the same fields before sending. They stay zero until the next step. Otherwise a frozen car would be predicted away with spinning wheels.
  - Add one to `teleport` in `resetCarInPlace`, on mount, and when a `movedCar.place` with `jump` is consumed. The controller then also puts wheels, steer, rpm and boost at rest, sharing that code with `resetCarInPlace`. A `?perf` glide places the car 120 times a second and must pass `jump: false`.
  - Status comes from the stores: workshop if the garage is open, away if `document.hidden`, paused if `paused`, else driving.
  - Test `SendClock`: 15 a second at 144 fps and at 60 fps, 2 a second below 0.1 m/s with no steering or throttle, an immediate send on a teleport, nothing for other statuses, never above 30 a second, and no burst after a 2 s gap. A glide never changes `teleport`. Paused at 20 m/s with wheelspin, the packet has zero velocity and rear omega.

- [ ] **4. Room server.** Create `realtime/package.json`, `realtime/tsconfig.json`, `realtime/wrangler.jsonc`, `realtime/roomRules.ts` with test, `realtime/worker.ts`, `realtime/smoke.mjs`, `realtime/.gitignore` (`node_modules/`, `.wrangler/`, `.dev.vars*`). Add `realtime/.wrangler/**` to the ignores in `eslint.config.mjs`. Add `realtime` to `exclude` in the root `tsconfig.json`, so the Next build does not check Worker types.
  - `realtime/` has its own lockfile and exact versions: wrangler 4.177.0, @cloudflare/workers-types 5.20261223.1. `wrangler.jsonc`: binding `ROOMS`, class `Room`, migration `new_sqlite_classes: ["Room"]` (required on the free plan), variable `ALLOWED_ORIGINS`. Locally, `realtime/.dev.vars` sets it to `http://localhost:3000,http://localhost:3100,http://192.168.0.5:3000`.
  - Worker: `GET /room/<code>` with an upgrade header; 404 for a malformed code; 403 if `Origin` is present and not listed exactly; then `ROOMS.get(ROOMS.idFromName(code), { locationHint: "apac-se" })`.
  - Room: `ctx.acceptWebSocket`, so an idle room sleeps free of charge. Keep `{ slot, token, name, build }` with `serializeAttachment`. No timers and no storage. A socket sends nothing to others, and is told nothing, before its hello.
  - Hello: a version other than `PROTOCOL` closes with 4002. For the same `token`, first clear the old socket's attachment with `serializeAttachment(null)`, then close it with 4004 and take over its slot. A socket without an attachment counts as not joined everywhere: slots, player list, relay and `leave`. Otherwise the lowest free slot, or 4001 when eight are taken. An empty name becomes `Driver` and the slot number. Reply `welcome`, tell the others `join`.
  - Binary: exactly 48 bytes, write the slot into byte 1, send to all others at once. A text message that does not parse, a binary one of another length, or a state or profile message before hello closes with 4003. Each socket has a bucket of 300 messages refilled at 40 a second, and an empty one closes with 4008: after a network stall, queued packets arrive together. Ping gets a pong with `Date.now() % 2 ** 32`. A socket that throws on send is skipped.
  - Close or error: tell the others `leave` only if the socket still has an attachment. Do not test the close code: a dead replaced socket ends with 1006. Answer a close with `ws.close(code, reason)`, using 1000 for 1005 and 1006.
  - `roomRules.ts` holds the slot, takeover and rate decisions as pure functions; test them, including a reload in a full room, 150 messages at once after a 10 s stall (accepted) and a steady 100 a second (closed).
  - `smoke.mjs <url>` opens 9 sockets with Node's `WebSocket`: 8 joined, the ninth closed with 4001; a packet from one reaches exactly seven with the right slot even when byte 1 was forged; after a takeover the welcome does not list the player's own slot and nobody is told `leave`; a forged origin is refused. Set it with `new WebSocket(url, { headers: { Origin } })`, which only Node has, and treat `error` before `open` as refused, since no `close` follows. Run `npx wrangler dev` in `realtime/`, then `node smoke.mjs ws://localhost:8787`. Expected: `all checks passed`.

- [ ] **5. Connection.** Create `multiplayer/useRoomStore.ts`, `multiplayer/connection.ts` and test; modify `GentingDriftGame.tsx`, `app/game` stays static.
  - Address from `NEXT_PUBLIC_GENTING_ROOMS_URL`; in development without it, `ws://<page host>:8787`; in production without it, status `unavailable`.
  - On open: `serverClock.reset()`, hello, then 5 pings 200 ms apart. After that one ping every 10 s, only while driving, so an idle room can sleep. Ping 5 times again on resume and when the tab becomes visible. Drop packets until the clock is ready, then send the current state once whatever the status, or a player who reconnects with the menu open stays invisible.
  - The connection is lost on close, on the window's `offline` event, or when a ping has no pong within 5 s. Browsers can keep a dead socket open for a long time. Detach the old handlers and reconnect without waiting for its close event.
  - Reconnect after 1, 2, 4, then 8 s with up to 20% variation, for as long as the player stays in the room. Never after 4001 (`full`), 4002 or 4003 (`outdated`), or 4004 (`replaced`). If the first connection fails three times, status `unavailable`. Reconnecting clears `remotes`.
  - On `join`, send the current state at once. On `leave`, remove the remote. Ignore state for unknown slots.
  - The token is random per tab in `sessionStorage`, the name in `localStorage` under `genting_drift_name`; both inside try/catch. Without a usable name, make `Driver ` plus a number from 1000 to 9999 and save it.
  - `GentingDriftGame` reads `?room=` in its mount effect, sets status `invited` and pauses. This must be after the existing state reset, which clears `paused`. Creating or joining writes the parameter with `history.replaceState`; Leave room and Drive alone remove it. Other parameters are kept. The connection lives in the module, so the workshop does not end it. Leaving the page closes it, and a development double mount does not open two.
  - Status packets are sent from store and `visibilitychange` subscriptions, not from a frame, since hidden and workshop have no frames.
  - Tests with a fake socket and clock: hello is sent again after a reconnect; no state packet before `welcome` or while closed; a full room does not retry; no pong for 5 s gives `reconnecting` and a new socket; nothing is sent while 256 bytes wait; an empty `localStorage` gives a name matching `/^Driver \d{4}$/`; reconnecting while paused sends one `paused` packet; hiding the tab sends one `away` packet; a build change sends `profile`.

- [ ] **6. Remote cars on the road.** Create `multiplayer/remoteModel.ts` and test, `multiplayer/RemoteCars.tsx`; modify `GameCanvas.tsx`, `effects/TireSmoke.tsx`, `models/SilviaModel.tsx` (export the low file path, body and wheel scales).
  - `GameCanvas`: `const live = !hidden && (!paused || inRoom(status))`. Use `frameloop={live || hidden ? "never" : "demand"}` and `<FrameDriver driving={live}>`. `Physics paused` stays `paused || hidden`.
  - `TireSmoke`: emit nothing while paused or held; existing puffs still fade. Without this a car paused mid-drift smokes forever.
  - `buildRemoteBody` runs `mergeCar` on the low model, then joins its meshes into four: paint (own material, `build.paint`), trim (all other opaque parts, vertex colours), glass, lamps (unlit vertex colours). `setLamps` rewrites the colours of the tail and reverse vertices only when a flag changes. Do not use `builtCars` or `SilviaModel`: they hold one car and dispose the rest.
  - Trim, glass and lamp materials are shared; paint is per car. All follow `carEnvironment`. See-through variants (opacity 0.35) are made and compiled at load, because switching `transparent` recompiles. Every transparent material sets `forceSinglePass`, or Three draws it twice.
  - All wheels are one `InstancedMesh` of 28 per wheel material (two materials), with a second see-through pair that ghosted cars' wheels move to. They are posed from `S15_WHEELS`, static suspension length and steer. Front spin comes from forward speed / 0.31595, rear from `rearOmega`, integrated locally.
  - One instanced shadow blob for all cars when shadows are not off, placed with `pavementHeightAt` and hidden if that differs from the car's height by over 0.35 m. No sun shadows from remote cars.
  - `<RemoteCars>` is a sibling of `CarController`, in its own `Suspense` and error boundary: loading must not blank the scene, and a failure must not stop the game. It loads nothing outside a room, and builds at most one body per frame.
  - Update at `useFrame` priority -2.6. Sending is a separate `multiplayer/StateSender.tsx`, a sibling of `CarController` outside that `Suspense` and boundary, at priority -2.55. Otherwise a slow or failed model download makes the local player invisible to everyone else.
  - Draw calls for seven cars: 28 bodies + 4 wheels + 1 shadow + 1 smoke + 1 skid marks = 35.
  - Visibility uses the distance to `carBody.current`, since that is what the world streams around: show under 0.85 of `min(viewDistance, 500)`, hide above 0.9. Potato shows the nearest four. See-through when closer than 2.5 m to the local car or 3 m to the camera, back to solid 0.5 m further out.
  - Test: every catalogue option, plus the heaviest build, gives four body meshes and under 46,000 triangles including wheels (measured: heaviest 45,414, default 39,227); two cars with the same build share no `Object3D`; disposing one leaves the other intact; braking changes only tail vertices.

- [ ] **7. Friends page, names and test drivers.** Create `ui/friendsRows.ts` and test; modify `ui/PauseMenuView.tsx`, `ui/RacingPauseMenu.tsx`, `ui/RacingPauseMenu.module.css`, `ui/SimpleGameHUD.tsx`, `physics/useDrivingInput.ts`, `graphics/PerfProbe.tsx`, `multiplayer/RemoteCars.tsx`.
  - Fifth tab "Friends" with one row list per status. The menu opens on it whenever the status is not solo. Join room closes the menu once joined; Create room keeps it open for the link.

    | Status | Rows |
    |---|---|
    | solo | Create room, Name |
    | invited, replaced | Join room, Name, Drive alone |
    | connecting | Cancel, Name |
    | joined, reconnecting | Copy invite link, Name, one per friend, Leave room |
    | full | Try again, Create room, Name, Drive alone |
    | outdated | Reload, Name, Drive alone |
    | unavailable | Try again, Name, Drive alone |

  - Copy: "Room is full. Eight people are already driving. Ask a friend to leave, or create your own room." / "This link needs a newer version of the game. Reload the page." / "Rooms are not available right now. You can keep driving alone, or try again later." / "This room is open in another tab. Join here instead?" If the clipboard is missing or refused, show the link in a selectable field.
  - `PauseRow` gains `id?: string` (React key; friends use their slot, so equal names do not collide) and `input?: { value: string; maxLength: number; onCommit(value: string): void }`, drawn as a labelled `<input>` with 16 px text and a visible focus ring beside a normal row button. Enter, a click or controller A on the button focuses the field. Enter or blur saves; an empty name restores the old one. It also gains `unavailable?: boolean`, drawn with `aria-disabled` but still focusable, and choosing it repeats the reason.
  - In `handleKeyDown`, after `stopPropagation` and the Tab branch, return for `INPUT` targets except Escape, which focuses the row's button, and up and down arrows, which save and move on. While a field has focus, the controller's A button must not run the row.
  - The selection follows the row's `id`, not its index: friends joining must not turn "Leave room" into a teleport under the player's thumb. If the row is gone, select the nearest one. If focus was on it or fell to `document.body`, focus the selected row, because the menu only hears keys while focus is inside it. Never take focus from an open field.
  - In `listenToKeys`, let `keyup` through for input targets, so a key held while the field takes focus is released.
  - Name tags: drei `Html` with `zIndexRange={[5, 0]}` (its default would cover the HUD), hidden beyond 200 m, with "paused" added when true. A HUD badge shows the number of drivers, or "Reconnecting". Announce joins, leaves and reconnecting in a polite live region that is always present: one in the HUD outside its `!paused` block, one inside the pause dialog.
  - `?perf&bots=7` adds test drivers that follow `routeFrame` with a drift angle, encoded and pushed through the real receive path with 60 ms delay and jitter. They need no server: they mount `RemoteCars`, give the clock one zero-offset sample, use slots 1-7, and stop once a room is joined. `?perf` also stops window blur from pausing, but still clears held keys, so two windows on one PC both keep running.
  - Tests: rows for each status; two friends named "Ali" give two keys; with Leave room selected, a friend joining and one leaving both keep it selected; after Create room by keyboard, arrows and Escape still work; Down from Copy invite link reaches Leave room; typing "wasdr " into the field leaves `drivingInput` and `softResetId` unchanged; key held, field focused, key released leaves the throttle off.

**Check A (the user drives it).** `npm run dev`, `npx wrangler dev`, two windows at `/game?perf&room=...`. In one, run `__GAME_PERF__.glide(500, 15, 60)` in the console and chase that car from the other; use the test drivers for drift angles, or a second person on a phone or laptop (`npx wrangler dev --ip 0.0.0.0`). Look at: following side by side, a flick, a handbrake turn, opening the menu, workshop and back, reload, hiding a window. Block the low model once and check that others still see you. Then tune only delay, distances, the 400 ms limit and the 120 ms constant. Do not start milestone B until close driving looks right.

## Milestone B: play with real friends (tasks 8-9)

- [ ] **8. Go live.** The user runs `npx wrangler login` and `npx wrangler deploy` in `realtime/`, then sets `NEXT_PUBLIC_GENTING_ROOMS_URL` (`wss://...`) with the host and redeploys the site. `ALLOWED_ORIGINS` lists the production address and `http://localhost:3000`.
  - Run `node smoke.mjs wss://...`. Drive for ten minutes with a friend on another connection. Record round trip, jitter and how far apart the two screens show the cars, in `docs/superpowers/plans/2026-12-25-genting-stage-4-measurements.md`.
  - Check the free limit. The dashboard shows raw messages, about 54,000 an hour per player, so it cannot tell whether the limit counts 20 to one. With the user's agreement, since it may use up that day's allowance, pass 100,000 raw messages in one UTC day and see whether the room still works. If it does not, one full room lasts only about 14 minutes a day on the free plan, and the user decides about the $5 plan.

- [ ] **9. Find each other.** Modify `physics/placeCar.ts`, `ui/friendsRows.ts`, `ui/SimpleGameHUD.tsx`.
  - Choosing a friend's row teleports: `keepRun()`, then `placeCar(distance - direction * 12, 0, direction, true)`, the `genting-reset-camera` event, then `setPaused(false)`. `keepRun` must come first, or a pending start point restarts the run. Direction is the sign of the friend's forward vector along `routeFrame(distance).tangent`.
  - The existing ground hold and loading message cover the wait for the road.
  - The row is unavailable, with the reason in its help text, when the friend's distance is unknown, they are in the workshop or away, or they have been silent for 3 s. A paused or off-road friend can be chosen: you arrive on the road beside them. It shows the distance to them.
  - Map: numbered dots, not colour alone, on the overview and round map, for all friends whatever their distance. Seven reused elements moved in the existing map update. Counter-flip the numbers on the round map, whose group is mirrored. Update both `aria-label`s.
  - Tests: 12 m behind for both directions; near 0 the distance clamps to the start; a teleport with a different `startPoint` leaves `resetId` and `score` unchanged.

## Milestone C: make it feel like drifting (tasks 10-12)

- [ ] **10. Smoke and skid marks.** Create `effects/carFx.ts`, `multiplayer/remoteFx.ts` and tests; modify `effects/TireSmoke.tsx`, `effects/SkidMarks.tsx`, `effects/skidTrail.ts`, `multiplayer/RemoteCars.tsx`.
  - Narrow both effects from `S15Vehicle` to `CarFx`; move their triggers to `smokes` and `skidIntensity` with the same thresholds. Local effects look exactly as before.
  - `updateCarFx` derives each wheel from the drawn pose: contact velocity = velocity + spin x arm, slip as in `s15Physics.ts:399`, omega from forward speed or `rearOmega`, point at `pavementHeightAt` when within 0.35 m, else pose minus static length and radius. No smoke below 1 m/s unless the rear wheels spin.
  - One extra smoke pool for all remote cars (48, 100 or 160 by effects level), nothing beyond 150 m or within 3 m of the camera. One extra `SkidTrail` of 8,192 with a new `trackCount` argument (default 4), track `slot * 4 + wheel`. Sample it per frame in steps under 1.2 m, since longer gaps break the line. End a slot's tracks on leave, hide and a changed `jumps`.
  - Tests: straight driving gives neither; 30° of slip at 15 m/s gives both; handbrake gives rear marks; two slots never join up; a jump breaks the line.

- [ ] **11. Sound.** Create `audio/RemoteVoices.ts` and test; modify `audio/GameAudio.tsx`.
  - Three voices (two on low effects) on `sound.context`, with their own bus at half gain, not through the local engine's compressor. Each: engine oscillator at `rpm / 30` Hz, one an octave below, a low-pass opened by throttle, a looped tyre sound, distance gain and an `equalpower` panner placed from `pose` and `listener`.
  - Silent beyond 150 m. A voice changes car only if the new one is 20% closer, and fades over 100 ms. Pitch shifts with closing speed, limited to 0.85-1.15. Fade out on pause, mute, leave, or when `drawn` is false. Remove before `sound.dispose()`, which closes the context.
  - Tests for `assignVoices(current: (number | null)[], cars: { slot: number; distance: number }[]): (number | null)[]`: nearest first, no flicker between two similar distances, freed on leave.

- [ ] **12. Measure and document.** Production build, page visible, fixed presets, 1920x1080, unlimited frame rate, adaptive resolution off.
  - Record solo first, on the loop and the climb, since no whole-frame result exists for the climb. Then `bots=7`: bunched at a start, drifting with smoke within 40 m, spread out, and joining during a glide.
  - Pass: at most 40 draw calls and 0.34M triangles over solo on every preset (seven of the heaviest build plus full smoke and skid pools come to 0.335M); High 99% of frames within 16.7 ms; no join frame over 50 ms; Auto does not drop a level when someone joins.
  - If draw calls fail, first join glass into trim beyond 60 m. If smoke fails, halve its pool.
  - Solo check: with no room there is no socket, no low-model download and no change in draw calls.
  - Update `components/game/README.md` with rooms, local setup, test drivers, deployment and the free limit.
