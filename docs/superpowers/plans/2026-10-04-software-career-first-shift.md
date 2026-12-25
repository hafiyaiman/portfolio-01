# Software Career Game: First Shift Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver one complete, believable software-agency shift in a desktop browser, playable alone with NPC colleagues or with up to three friends.

**Architecture:** A pure TypeScript simulation supplies the rules and story facts. One authoritative Node service serializes commands, saves consequential results before acknowledgement, and synchronizes browser clients. React supplies the workstation interface and React Three Fiber supplies the office; both consume the same player-safe state.

**Tech Stack:** Node 24 LTS, pnpm, TypeScript, React 19, Vite 8, React Three Fiber 9, Three.js, Socket.IO 4, better-sqlite3, Zod, Vitest, React Testing Library and Playwright. Use stable releases compatible with these majors; resolve and lock exact versions in Task 1. No real AI service, game-physics engine or external art pipeline is required for this slice.

**Spec:** [Approved game design](../specs/2026-10-04-software-career-game-design.md).

## Global Constraints

- A desktop-browser workplace comedy for solo players and 1–4-player online co-op.
- Story, believable engineering decisions and familiar developer humour take priority over visual polish.
- A shift targets 15–20 active minutes.
- At most one major crisis runs at a time in the first version.
- Repeated flavour scenes have a three-shift cooldown; resolved named incidents cannot recur without a newly recorded cause.
- Duplicate roles are allowed; essential uncovered tasks receive NPC coverage.
- Disconnect: retain the player's role for 60 seconds, then let an NPC cover essential work.
- If everyone leaves, pause and save.
- No cross-campaign import of money or mutable relationship state in the first release.
- First target: desktop keyboard/mouse at 1280×720 and larger.
- Chrome, Edge and Firefox form the initial verification matrix; Safari support must be validated before advertised.
- Performance target: at least 30 fps on an agreed integrated-graphics test device; selecting and measuring that device belongs to the implementation feasibility task.
- Save errors prevent acknowledgement of durable consequential actions; the UI reports pending/retry state without pretending success.
- Read the installed Next.js guides before any Next.js code changes.

## Review Focus

1. A refresh after a committed AI request but before its acknowledgement must not charge again: Task 3 transaction/receipt test and Task 8 browser recovery test.
2. An NPC and returning player complete the same work at once: Task 4 ownership-generation test proves exactly one result wins.
3. A stale passing test is used to release a newer patch: Task 2 test evidence is tied to a candidate version, and Task 6 displays the mismatch.
4. A hidden browser tab, server restart or solo reading pause changes timer behaviour: Task 4 clock tests prevent browser-owned time and offline catch-up; Task 8 checks focus recovery.
5. Private clues or fictional “code” supplied as chat leak into story truth or execute: Task 4 projection and escaped-chat tests; Task 7 rejects unknown fact references.

## Scope and project location

This plan implements Phase 1 only. Basic saves and reconnection are included now because they underpin private co-op; Phase 2 expands these into multi-shift persistence. The 22-meme catalogue, five-shift campaign, full story director, job hopping and multiple employers remain in the approved roadmap. Do not represent this slice as the finished endless career game.

Proposed standalone game root: `C:/Users/USER/workspace/ship-happens`. It did not exist during planning. All code paths below are relative to that root. This plan does not authorize replacing the portfolio application. At execution, use a writable game workspace; if the selected root is unavailable, obtain workspace access before creating it. Keep the reviewed spec and plan with the game under the same `docs/superpowers/` paths. The current portfolio receives documentation only.

Use one repository with `src/shared`, `src/sim`, `src/content`, `src/server` and `src/client`. This avoids workspace-package publishing overhead while preserving module boundaries. Browser code must not import server/content definitions containing unrevealed facts; build projections on the server.

Development: Vite on localhost:5173 proxies `/api` and `/socket.io` to localhost:3001. Production build: Node serves the static client and session endpoints from one origin, with a persistent SQLite volume. One service process owns all rooms in this slice. Public hosting, a domain, paid infrastructure and account systems are not part of this execution plan. Two local browser contexts prove co-op; genuine remote friend testing requires a separately available reachable staging host.

### Verified technical rationale

- Vite supports a React TypeScript client and static production output; the realtime simulation has its own server. [Vite guide](https://vite.dev/guide/).
- React 19 and Fiber 9 are the documented matching majors. [Fiber installation](https://r3f.docs.pmnd.rs/getting-started/installation).
- Socket.IO ordering does not provide durable exactly-once delivery. Implement command receipts and recovery explicitly. [Delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/), [recovery limitations](https://socket.io/docs/v4/connection-state-recovery/).
- SQLite transactions suit the bounded single-process prototype; do not scale it by launching competing independent room owners. [better-sqlite3 documentation](https://github.com/WiseLibs/better-sqlite3).
- Use a maintained Node 24 LTS release and verify package engine compatibility when locking dependencies. [Node releases](https://nodejs.org/en/about/previous-releases).

The existing portfolio uses Next.js and Fiber. Its local Next.js SPA guide was read during planning; no existing portfolio component is assumed reusable or copied into the new game.

## Slice decisions and acceptance fixtures

Company: fictional **KopiStack Studio**. Product: **LunchLoop**, a fictional ordering service. NPCs: Mira (PM, protecting the client relationship), Sara (QA, protecting actual purchasing workflows), Dev (operations, protecting recoverability), Farid (senior, understands historical constraints), and Jun (junior, enthusiastic but capable). Text uses occasional contextual Malaysian slang and no voice requirement.

The three playable problems are obsolete local configuration, an ambiguous discount request and an AI patch requiring review. Six comic beats are setup in five minutes, small change only, works on my machine, token gone, AI removed the test, and LGTM. Every beat has a discoverable technical cause. Other catalogue items are deferred.

Rules fixed for this slice:
- Shift length is 1,080 simulation seconds (18 active minutes); a team may end early after deciding a release outcome. The hard stop records unfinished work as deferred rather than locking the campaign.
- The original release `r0` has discounts disabled and correct ordering. Local configuration starts with a stale API endpoint; production is healthy. Updating local configuration is a separate action from releasing product code.
- One cart contains an eligible RM100 item and an excluded RM50 item. A 20% discount on eligible items yields RM130. The faulty candidate discounts the whole cart and yields RM120. Store amounts in integer sen: 13000 versus 12000.
- Candidates use monotonically increasing IDs. Tests, reviews and release confirmations refer to the exact candidate ID. Unit coverage on eligible-only purchases can pass while missing the excluded-item defect. Full coverage checks both.
- The assistant starts with a shared 1,000-token fictional allowance. A narrow request costs 200 and broad repository request costs 800. The cost is shown before requesting. A broad request is not guaranteed to be more useful. Responses are authored; neither request contacts an AI provider.
- An assistant response creates an inspectable proposal; it never silently applies edits. One proposal offers to remove the exclusion assertion. Accepting it reduces coverage visibly and does not repair the faulty implementation.
- Implementing correctly takes 60 seconds; taking the shortcut or applying a reviewed proposal takes 30; reviewing takes 20; running either suite takes 20; deploying takes 10. These are compressed game times, not claims about real engineering productivity.
- Safe release requires a current candidate, a fresh passing selected suite and explicit confirmation. Incomplete coverage shows a warning but permits a deliberate release. A diagnosed failing suite blocks ordinary release until repaired. No hidden “Friday penalty.”
- Faulty release + one simulated customer purchase causes one over-discount record of 1000 sen. Disable discounts to mitigate; roll back to `r0` to restore application behaviour. Neither action erases the recorded customer impact.
- A subsequent correct release and full regression suite resolves the root cause. Endings: caught before release, healthy release, shipped-and-mitigated, or honest delay. No scene claims an outage if none occurred.
- All players start with energy 100 and stress 20. Every active work minute costs 2 energy; an active incident adds 3 stress per minute. Pantry rest for 30 seconds restores 10 energy and removes 5 stress, with a 120-second repeat cooldown. Stats clamp to 0–100. Stress at 80 or higher increases newly started task durations by 25%; it cannot change task correctness. Values are tuning constants, covered by tests.
- Critical story acknowledgement unlocks that task's deadline; the overall shift still has a hard stop. Solo substantial reading pauses simulation. Co-op pause requires all connected humans. Pings, journal and chat remain available while paused.

## Task 1: Establish the isolated project and shared domain contracts

**Files:** Create `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `tsconfig.server.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `.gitignore`, `.env.example`, `index.html`, `src/shared/{model,commands,views}.ts`, `src/sim/{initial-state,fixtures}.ts`, `tests/sim/contracts.test.ts`, `docs/verification/environment.md`.

**Interfaces:** `Role = 'developer'|'qa'|'devops'|'pm'`; `createCampaign(seed: number): CampaignState`; `createFixture(name: 'fresh'|'faulty-candidate'|'healthy-candidate'|'faulty-live', humans?: number): CampaignState`. Campaign state includes schemaVersion 1, seed, revision, simulationSeconds, phase, players, memberships, work ownership generations, candidate/release records, test evidence, configuration, budget, stats, known facts, scene history, journal and customer impacts. Fixture construction must use the same domain invariants as production initialization.

`PlayerCommand` is a Zod-validated discriminated union: chooseRole, startShift, sit, stand, acknowledgeScene, clarifyScope, fixLocalConfig, implement (correct|shortcut), requestAi (narrow|broad), applyProposal, review, runTests (basic|full), deploy, disableDiscount, rollback, delegate, takeOver, rest, setReading, votePause, endShift. Envelopes are `{id, expectedRevision, command}`; player identity comes only from the session. ActionResult is `{ok:true, revision, eventIds}` or `{ok:false, code, revision}`. Command codes include STALE, INVALID, BUSY, INSUFFICIENT_BUDGET, UNAUTHORIZED and PERSISTENCE_UNAVAILABLE. `chooseRole` carries `role:Role`; `sit` carries `deskId:string`; startShift and stand carry no payload. Role selection is a lobby action; any connected member may start the prepared shift, locking the initial workload count. Movement remains a separate ephemeral message, never a durable revision command.

Define these shared names once: `Candidate` has `id:number`, `mode:'correct'|'shortcut'` and `exclusionAssertion:boolean`; `Cart` is `{items:Array<{priceSen:number,quantity:number,discountEligible:boolean}>,discountPercent:number}`; `Vec2` is `{x:number,z:number}`. `CampaignState.candidate` may be null; fixtures with candidates use ID 1. `RoleSchema` and `PlayerCommandSchema` are the exported schema names. Exact request shapes include `{type:'requestAi',scope:'narrow'|'broad'}`, `{type:'implement',approach:'correct'|'shortcut'}`, `{type:'runTests',suite:'basic'|'full',candidateId:number}`, `{type:'deploy',candidateId:number,confirmIncompleteCoverage:boolean}`. Task 1 defines other union fields adjacent to their named domain records; later tasks consume this shared module rather than invent alternate wire types.

Representative test body for the named contract case:
```ts
expect(createCampaign(42).budget.remaining).toBe(1000);
expect(createCampaign(42).simulationSeconds).toBe(0);
expect(RoleSchema.safeParse('administrator').success).toBe(false);
```

- [ ] Write `contracts.test.ts` assertions: `createCampaign(42).budget.remaining === 1000`, `.simulationSeconds === 0`, `.liveRelease.id === 'r0'`; malformed role and non-finite numeric command fields fail parsing; unknown command keys are rejected.
- [ ] Run `pnpm exec vitest run tests/sim/contracts.test.ts`; expect unresolved initializer/schema exports before implementation.
- [ ] Implement the contracts, invariant-preserving initializer and fixtures. Set root scripts `test` (vitest run), `typecheck`, `lint`, `dev` (client/server together), `build` (client + server), `start` (compiled server), and `test:e2e` (playwright test). Use ESM throughout. Lock compatible stable dependencies and record exact Node/pnpm versions and the intended GPU test device, or explicitly record that physical-device verification is unavailable.
- [ ] Run the contract tests and `pnpm typecheck`; expect green. Confirm dependency installation does not modify portfolio lockfiles. Do not claim the 30-fps hardware target without measurement.
- [ ] Commit this task's explicit file list as `chore: establish game domain and isolated project` when Git writes are permitted.

## Task 2: Implement the engineering simulation and timed work

**Files:** Create `src/sim/{transition,work,product,ai,stats,replay}.ts`, `tests/sim/{engineering,work,replay}.test.ts`.

**Interfaces:** `transition(state: CampaignState, actorId: string, command: PlayerCommand): TransitionResult`; `advance(state: CampaignState, seconds: number): TransitionResult`; TransitionResult contains immutable next state, ordered DomainEvents and ActionResult. Each DomainEvent carries sequence, type, actorId, simulation time, causeEventId when applicable and typed payload. `cartTotalSen(candidate: Candidate, cart: Cart): number`; `replay(initial: CampaignState, events: DomainEvent[]): CampaignState`. Simulation functions have no wall-clock, networking or database calls.

`TransitionResult` uses properties `{state,events,result}`. Fixture humans have IDs `p1` through `p4`. A cart assertion is:
```ts
const cart = { items: [
  { priceSen: 10000, quantity: 1, discountEligible: true },
  { priceSen: 5000, quantity: 1, discountEligible: false },
], discountPercent: 20 };
expect(cartTotalSen(createFixture('healthy-candidate').candidate!, cart)).toBe(13000);
expect(cartTotalSen(createFixture('faulty-candidate').candidate!, cart)).toBe(12000);
```

- [ ] Write tests named `eligible_discount_only`, `tests_belong_to_candidate`, `tokens_are_not_production`, `rollback_preserves_customer_impact`, `completed_work_applies_once`, `stress_never_changes_correctness`. Assertions include `cartTotalSen(correct, cart) === 13000`, faulty `=== 12000`; budget after broad+narrow `=== 0`, further request returns INSUFFICIENT_BUDGET with unchanged production; a passing test on candidate 1 does not authorize candidate 2; rollback retains `customerImpacts[0].amountSen === 1000`; a 60-second correct task completes at 60, not 59; 80 stress turns its duration into 75 and retains the correct output.
- [ ] Run `pnpm exec vitest run tests/sim`; expect missing transition/product/work implementations, not a passing stub suite.
- [ ] Implement action validation, pending work and completion events. Charge assistant allowance at accepted request start; proposals become available at completion. Reject duplicate pending work by actor/task. Keep token debits and customer impacts in separate domain records. Task ownership generation must match before applying completion. Full regression coverage retires the matching defect only after the corrected release is live. Rerunning a resolved branch creates no new impact without a new faulty release and purchase.
- [ ] Test configuration repair independently of deploy; basic tests pass for the faulty candidate while full tests fail. Add `replay(initial, recordedEvents)` deep-equality assertion against the final state, including seed cursor and stats. Run all simulation tests and typecheck; expect green.
- [ ] Commit as `feat: simulate evidence-driven engineering work`.

## Task 3: Save accepted outcomes and make retries safe

**Files:** Create `src/server/persistence/schema.sql`, `src/server/persistence/store.ts`, `src/server/persistence/commit.ts`, `tests/server/persistence.test.ts` and `tests/server/recovery.test.ts`.

**Interfaces:** `openStore(path: string): CampaignStore`; `store.load(campaignId: string): CampaignState|null`; `store.commit(input: CommitInput): ActionResult`; `store.receipt(campaignId: string, actorId: string, commandId: string): ActionResult|null`; `store.close(): void`. CommitInput includes campaign ID, actor, command ID, expected revision, next state, events and receipt. SQLite unique key is `(campaign_id, actor_id, command_id)`.

- [ ] Write tests `lost_ack_is_not_a_second_charge`, `failed_transaction_changes_nothing`, `restart_preserves_cause_chain`, `unsupported_save_is_not_overwritten`. Accept a 200-token request, close/reopen store and resubmit its ID: remaining budget stays 800 and receipt matches; inject failure between event insert and snapshot update: loaded revision/budget stay unchanged; unknown schema version returns a readable load error without rewriting bytes.
  Receipt assertions after arranging the described retry are `expect(store.load(campaignId)!.budget.remaining).toBe(800)` and `expect(store.receipt(campaignId, 'p1', commandId)).toEqual(firstReceipt)`.
- [ ] Run `pnpm exec vitest run tests/server/persistence.test.ts tests/server/recovery.test.ts`; expect missing store exports.
- [ ] Implement migrations with schema version 1, transactional event/receipt/snapshot writes and optimistic revision check. Check receipts before revision validation. Persist consequential transitions and acknowledged elapsed-time checkpoints; batch elapsed progress at one-second boundaries and before any command. On crash, resume from the last committed second without offline catch-up. Never broadcast or acknowledge a failed commit. Persist guest identity/session hashes and invite metadata separately from player-visible campaign state.
- [ ] Run both test files and a recovery test that discards in-memory state and reconstructs the campaign; expect identical durable facts, receipts and active-work remaining duration. Document maximum uncommitted clock loss of one second, with no loss of acknowledged actions.
- [ ] Commit as `feat: persist campaign outcomes and command receipts`.

## Task 4: Private rooms, authoritative time and NPC coverage

**Files:** Create `src/server/{main,rooms,identity,clock,npc,projection,transport}.ts`, `src/shared/protocol.ts`, `src/client/session/{transport,store}.ts`, `tests/server/{rooms,npc,projection}.test.ts`, `tests/integration/session.test.ts`.

**Interfaces:** `createGameServer({store,clock}): {listen(port:number):Promise<void>,close():Promise<void>}`; Clock exposes `nowMs():number`. POST `/api/campaigns` creates a room and host identity; POST `/api/join` exchanges an invite for membership; GET `/api/session` restores membership. Same-origin HttpOnly session cookie identifies the guest. Invite token is 128 random bits, carried in URL fragment and exchanged in a POST body; do not place the identity credential in the invite. `projectForPlayer(state, playerId): PlayerView` excludes unrevealed facts and credentials.

Socket events: client `command` with the shared envelope and acknowledgement; `movement` with sequence and normalized input; `chat` with plain text up to 300 characters; `ping` with known target ID. Server sends projected `snapshot`, `presence`, `chat` and `ping`. Only durable commands use campaign revision; movement and chat cannot continually invalidate engineering actions. `sendCommand(command): Promise<ActionResult>` retains the envelope in sessionStorage until receipt resolution, including across refresh, and never silently resubmits a rejected stale choice.

- [ ] Write tests `four_members_fifth_rejected`, `host_leaves_team_continues`, `npc_after_60_seconds`, `npc_takeover_race`, `solo_read_pause`, `all_absent_pause`, `chat_is_not_story_truth`. Assertions: NPC takeover absent at 59,999 ms and eligible at 60,000 ms; old generation completion cannot apply after takeOver; two clients observe the same revision/budget; rogue membership and guessed player IDs cannot read room state; HTML chat remains text and cannot insert a fact. Assert a player cannot access unrevealed acceptance criteria through snapshot payloads.
  Compare projected client snapshots with `expect(firstView.revision).toBe(secondView.revision)` and `expect(firstView.budget.remaining).toBe(secondView.budget.remaining)`. Rejected unauthorized joins return HTTP 403; a fifth new human returns HTTP 409. Rejoining an existing member does not consume an additional slot.
- [ ] Run `pnpm exec vitest run tests/server/rooms.test.ts tests/server/npc.test.ts tests/server/projection.test.ts tests/integration/session.test.ts`; expect missing service logic.
- [ ] Implement one serialized command queue per room, authenticated membership, input validation and projection. Validate origin and bound payload/rate limits (commands 10/s, chat 2/s, movement 20/s per player). Socket.IO is transport, not persistence. Reconnect uses stored receipts plus fresh snapshot; do not rely solely on transport recovery. Deduplicate pending actions from browser refresh.
- [ ] Implement a server monotonic clock, normalized into durable one-second advance commands; roster grace uses wall time, gameplay work uses simulation time. Solo reading and unanimous connected-player pause stop advancement. No humans means immediate pause. Recalculate votes as membership changes and clear them after resume. Loss of focus sends zero movement; client timers never advance gameplay.
- [ ] Implement NPC task queues with visible owner/ETA/result. At shift start choose one shared critical chain for every group; 2/3/4 humans add 1/2/3 optional documentation, monitoring or customer-clarification jobs. Mid-shift joining adds no deadlines. Unclaimed essential work can be delegated immediately; tasks abandoned on disconnect use the 60-second grace. All actors use the same rule engine and atomic ownership generation.
- [ ] Run the server/integration suites, including duplicate roles, all-player disconnect/restart and concurrent deploy requests; exactly one candidate release commits and the stale requester sees STALE. Expect green.
- [ ] Commit as `feat: support private solo and co-op sessions`.

## Task 5: Office movement and seated workstation shell

**Files:** Create `src/client/{main,App}.tsx`, `src/client/styles.css`, `src/client/office/{Office,Avatar,CameraRig}.tsx`, `src/shared/office-layout.ts`, `src/server/movement.ts`, `src/client/office/input.ts`, `src/client/ui/{Lobby,Hud,Settings}.tsx`, `tests/server/movement.test.ts`, `tests/client/input.test.ts`, `tests/e2e/office.spec.ts`, `playwright.config.ts`.

**Interfaces:** `Office({view,onInteract})`, `Hud({view})`, `Lobby({onSessionReady})`; office-layout exports walkable bounds, obstacle rectangles and interaction anchors. `stepMovement(position: Vec2,input: Vec2,deltaSeconds:number): Vec2` uses normalized speed 3 m/s, clamped time step and deterministic collisions. Seated state is server-authorized at a free desk within 1.5 m. Camera view is client-only and derived from the accepted seat state.

- [ ] Write movement tests: diagonal distance never exceeds straight-line speed; crossing a desk is blocked; interaction at 2 m fails; two concurrent seat requests produce one owner. Write browser checks for keyboard movement, sit, camera change and two-stage Escape (close panel, then stand). Typing WASD in chat must not move an avatar.
  At a collision-free spawn, check `expect(Math.hypot(next.x-start.x, next.z-start.z)).toBeLessThanOrEqual(3 * deltaSeconds + 1e-6)` for diagonal input. `data-testid="view-mode"` exposes `office` or `seated` for the browser assertion `await expect(page.getByTestId('view-mode')).toHaveText('seated')` after a successful interaction.
- [ ] Run movement/input unit tests and `pnpm exec playwright test tests/e2e/office.spec.ts --project=chromium`; expect missing office/lobby UI.
- [ ] Build the office using original primitive geometry: four desks, NPC discussion anchors, meeting corner and pantry. Use simple ground-plane collision, remote interpolation and local prediction corrected by server snapshots. Clamp render pixel ratio to 1 in low mode, avoid realtime shadows there, and offer reduced camera motion. Movement snapshots are ephemeral; save last valid positions with campaign checkpoints and reset invalid positions to spawn on load.
- [ ] Add lobby creation/invite joining, pending connection/error/retry states, named responsibility selection, duplicate-role support, readable HUD, a 100/125/150% text scale setting and WebGL-unavailable explanation. Preserve all gameplay state when the camera/UI mode changes. Do not load the full hidden content bundle into the browser.
- [ ] Run office browser and movement tests; capture viewport checks at 1280×720 with 150% text scaling. Expect no blocked essential controls or movement leakage while typing. Record initial rendering measurement in `docs/verification/environment.md` without claiming unavailable hardware coverage.
- [ ] Commit as `feat: add explorable office and seated camera`.

## Task 6: Workstation gameplay and readable engineering evidence

**Files:** Create `src/client/workstation/{Workstation,Tickets,TeamChat,CodeReview,TestConsole,ProductRelease}.tsx`, `src/client/workstation/{useCommand,format}.ts`, `tests/client/workstation.test.tsx`, `tests/e2e/workstation.spec.ts`.

**Interfaces:** `Workstation({view,sendCommand,onClose})` with PlayerView and the Task 4 sender; each panel receives only its relevant PlayerView slice and commands. Money formatter consumes integer sen. All code snippets/logs are escaped text; the product preview is a UI over simulated cart state, never eval, shell execution or arbitrary embedded pages.

- [ ] Write assertions for correct price display `RM130.00`, faulty `RM120.00`, missing local endpoint evidence and the full-suite exclusion failure. Token preview shows 200/800 before confirmation; an insufficient request is disabled with manual investigation available. A changed candidate marks old test output as stale. Budget and deploy result remain unchanged in the UI until server acknowledgement.
  Use stable accessible labels: `expect(screen.getByLabelText('Cart total')).toHaveTextContent('RM130.00')`; `expect(screen.getByRole('button', {name:'Request narrow AI help — 200 tokens'})).toBeDisabled()` at zero allowance. Labels for other actions must describe effects, not implementation method names.
- [ ] Run `pnpm exec vitest run tests/client/workstation.test.tsx` and the Chromium workstation browser test; expect absent panels.
- [ ] Implement all five spaces with inspectable clues, readable diffs, proposal accept/reject, coverage markers, queues/ETAs, release confirmation and rollback history. Represent action trade-offs accurately; disclose a known failing test instead of labelling it random risk. Use jargon tooltips and plain-language alternatives. Include delegation, takeover, review and asking colleagues so every role can contribute without exclusive gates.
- [ ] Implement durable journal, quick pings and bounded escaped team chat. Focus the opened panel, restore focus on close, stop camera input while typing, and preserve task progress when leaving the desk. Display pending save/reconnect status; allow receipt lookup before any repeated action.
- [ ] Run component/browser tests including screen focus, 150% text and a no-token manual completion path; expect green and no real AI/network provider requests.
- [ ] Commit as `feat: make engineering work playable at the workstation`.

## Task 7: Author the first shift and its consequence-based endings

**Files:** Create `src/content/{schema,cast,first-shift}.ts`, `src/sim/{story,recap}.ts`, `src/client/ui/{Conversation,Recap,Journal}.tsx`, `scripts/validate-content.ts`, `tests/content/first-shift.test.ts`, `tests/sim/story.test.ts`, `docs/content/accuracy-sources.md`; modify `src/server/rooms.ts`, `src/sim/transition.ts`, `src/client/App.tsx` and `src/server/projection.ts` to integrate scenes and recaps.

**Interfaces:** `validateContent(content: StoryDefinition[]): ContentIssue[]`; `selectScene(state: CampaignState): Scene|null`; `buildRecap(state: CampaignState): Recap`. Scene definitions include ID, cast, required/forbidden facts, known-to character rules, acknowledgement owner, choices, emitted command mappings, cooldown/category and terminal outcome. Recap entries link actual event IDs; no invented blame.

- [ ] Write story tests `catch_prevents_incident`, `unsafe_release_can_be_mitigated`, `honest_delay_is_terminal`, `fixed_defect_stays_fixed`, `no_unknown_callback`, `one_crisis_only`. Healthy/caught paths must have zero customer-impact events; faulty-live mitigation retains its impact and links the introducing release; deadline at 1080 seconds creates a recap even with pending work. Invalid fact/character/command references cause validator failure. The same exact joke cannot be selected in consecutive shift fixtures; flavour has a three-shift cooldown.
  After arranging the healthy legal-command path, assert `expect(state.customerImpacts).toHaveLength(0)`; after advancing to the hard stop, `expect(state.phase).toBe('recap')`. Export the content array as `FIRST_SHIFT`, with `expect(validateContent(FIRST_SHIFT)).toEqual([])` for the complete pack.
- [ ] Run `pnpm exec vitest run tests/content/first-shift.test.ts tests/sim/story.test.ts`; expect missing story definitions/director.
- [ ] Write complete scene/dialogue content for the three problems and six beats. Include two useful colleague responses per problem, a helpful narrowly prompted AI proposal and the test-deleting proposal; the joke must not teach that AI always fails. Give all four endings a character reaction, visible business result and a factual future hook. Source-check the technical claims and record links/explanations in accuracy-sources; use provider documentation only to ground distinctions, never real provider billing claims for the fictional 1,000-token balance.
- [ ] Implement a minimal fact-gated selector with one-major-crisis limit, cooldown checks and routine/rest fallback. Persist scene acknowledgements and resolution facts. At 1080 stop new work, record unfinished actions as deferred, and show recap; cancelled unfinished work has no completion effect and accepted AI cost remains spent. Recap return offers revisiting the journal or explicitly starting a fresh separate campaign, not a fake endless continuation.
  Integrate scene selection into the candidate transition before the store transaction: its emitted scene events and engineering events commit together. Only then broadcast projected scenes. Do not append narrative facts in a separate unsaved client-side step. Server-owned acknowledgements feed the same transition path; App displays only projected current scenes and the persisted recap.
- [ ] Run content validation via `pnpm exec tsx scripts/validate-content.ts` and both suites; expect zero issues and all four endings reachable through legal player commands. Test the endings with 1–4 humans/NPCs in a headless session using Task 4's real service.
- [ ] Commit as `feat: author first shift with memorable causal stories`.

## Task 8: Verify the whole slice and package a reviewable build

**Files:** Create `tests/e2e/{solo,coop,recovery,accessibility}.spec.ts`, `tests/integration/complete-shift.test.ts`, `docs/verification/{results,playtest-guide}.md`, `README.md`, `.github/workflows/check.yml`; modify `playwright.config.ts` and package scripts for the final check suite.

**Interfaces:** Consume the actual HTTP/session/UI boundaries; tests must not edit live client state to bypass required actions. Controlled server clock injection is allowed only in a test server configuration that is not exposed in production. Fixture accounts/data are created in isolated temporary databases.

- [ ] Write acceptance cases: solo NPC-supported healthy release; four humans with duplicate roles catching the bug; unsafe release/mitigation; honest delay; host exits and others continue; exhausted AI allowance manual path; reconnect after an accepted command whose acknowledgement is lost. Assert exact shared revision, remaining budget, release and root-cause facts across clients.
- [ ] Add the five Review Focus regressions where noted: refresh restores the same command ID, takeover completion is unique, stale evidence cannot silently authorize deploy, offline/paused time does not consume the shift, and chat HTML/unknown facts stay inert. Simulate connection latency and duplicate messages at service boundaries, not arbitrary sleeps.
- [ ] Run `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build` and `pnpm test:e2e`. The browser matrix is Chromium, installed Edge channel and Firefox. Report any unavailable browser as unverified, not passed. CI runs unit/integration checks and Chromium/Firefox browser checks; Edge is a documented local check if unavailable in CI.
- [ ] Start the production build with `pnpm start` against a fresh temporary save path and complete a solo and two-browser co-op smoke run. Verify restart restores acknowledged actions. Inspect UI at 1280×720 and a larger desktop viewport, with text scaling and reduced motion. Capture screenshots of the office, workstation and each ending.
- [ ] Record real test commands/results, available browser versions and measured performance. A 60-second busy-office run at 1280×720 in low mode must sustain the 30-fps target on the agreed physical device; simulated/virtualized rendering is not evidence for that hardware claim. If the device is unavailable, flag the performance gate as open.
- [ ] Write a playtest guide for two solo and two co-op sessions including a non-developer. Record time without meaningful actions, understood cause/consequence, recalled joke and desire to continue. Do not claim human enjoyment was validated by automated tests. If participants or remote staging are unavailable, deliver the build with those gates explicitly open.
- [ ] Complete README local run/save/recovery instructions and the test CI configuration. Commit as `test: verify first playable solo and co-op shift`. Link the runnable local build, results and screenshots for review; do not deploy, publish or purchase hosting as part of this task.

## Coverage and later plans

Approved spec sections 1–3 and 9 map to Tasks 1, 2, 5 and 6; section 4's basic fact/cooldown constraints map to Task 7; section 5's first slice maps to Tasks 2, 6 and 7; section 6's six selected beats map to Task 7; section 7 maps to Tasks 3 and 4; section 10 maps to Tasks 1–4; Phase 1 and relevant verification gates map to Task 8. Section 8 career moves, multi-shift relationships and the remaining story catalogue are deliberately later phases, not missing tasks in this slice.

Next plans after playtesting: five-shift persistent arc; expanded story director and continuing workplace; career/job-hopping chapter transitions; additional employers and content. Keep campaign/company identifiers in this slice's records so future moves do not require rewriting history, but do not implement career UI prematurely.

## Execution handoff

Plan self-review: checked approved-spec coverage, type/interface naming, exact gameplay fixtures, failure cases and phase boundaries. This is a plan, not evidence that the game exists or passes tests. Only documentation was changed during planning.

Recommended execution: **subagent-driven**, because persistence, shared simulation and multiplayer recovery benefit from independent task review. Native execution is also viable: one implementer completes tasks in sequence, then an independent reviewer checks the whole change. User review of this plan and selection of execution method are the next Superpowers workflow step before implementation.
