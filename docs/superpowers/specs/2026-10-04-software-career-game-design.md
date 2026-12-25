# Software Career Game — Design and Roadmap

Date: 2026-10-04
Status: Approved by the user on 2026-10-04 ("proceed"); phase-one implementation plan prepared separately for review.
Working title: Ship Happens (provisional, not a cleared product name).

## 1. Intent and agreed direction

A desktop-browser workplace comedy for solo players and 1–4-player online co-op. Explore a 3D office in third person, sit at a workstation to work in first person, and build an ongoing software-engineering career. Story, believable engineering decisions and familiar developer humour take priority over visual polish.

The user selected authored story arcs combined with a persistent simulation. Individual arcs finish; the career has no mandatory ending. Job hopping introduces new workplaces while relationships and career history persist. The game should be accessible to non-developers without making engineers endure technically meaningless puzzles.

Working assumptions retained for review: Malaysian workplace setting with internationally understandable dialogue; four initial responsibilities (Developer, QA, DevOps, PM); duplicate roles allowed; one shared active company in co-op. These are design defaults, not additional explicit user selections.

Reference: https://wardrun.app/ . Inspected its public menu, location-selection screen and How to Play on 2026-10-04. Observed illustrated 3D surroundings, prominent functional cards, keyboard movement, contextual interaction, jobs from messages/conversations, short activities and workplace pressure. Its instructions distinguish timed activities from paused reading/choices. No full campaign or multiplayer session was evaluated. This design borrows broad readability and work-simulation principles, with original setting, writing, assets and interface composition.

## 2. Player promise and experience

“Build a career with your friends, ship software, and live with the stories your decisions create.”

A shift targets 15–20 active minutes. Players receive context, agree priorities, investigate, implement, verify and release or postpone. A recap explains consequences and records unfinished threads. Good shifts, successful mentoring and quiet recovery periods are necessary alongside crises.

Players solve evidence-based problems through small diffs, logs, test cases, dialogue and implementation choices. No free-form programming knowledge is required. Plain-language explanations sit beside optional technical detail. Understanding evidence must outperform guessing or simply choosing the longest action every time.

Office movement serves relationships, meetings, help and recovery. Routine digital handoffs happen at the workstation; players need not cross the office for every approval. Seated mode keeps the same office alive behind the screen. Escape returns control to the office after closing the current workstation panel. Pending work survives standing up.

The workstation has five functional spaces: tickets, team chat, code/review, test/log console and product preview/release dashboard. These are simplified fictional tools, not full operating-system replicas.

## 3. Engineering accuracy contract

Every technical incident must define a concrete trigger, affected component/version, observable evidence, impact, mitigation and lasting remedy. Consequences originate from state and decisions; humour may exaggerate reactions, not change the causal rules.

- Friday releases are risky when staffing, coverage or recovery readiness is poor. The calendar does not randomly break correct code.
- Local success and production failure require a difference such as configuration, data, load or dependencies.
- A passing test suite proves the checked behaviours, not the absence of all bugs. A flaky test needs a modelled cause such as ordering or timing.
- A rollback can restore an earlier compatible application version. It does not automatically undo customer transactions or destructive data changes.
- Code attribution identifies the introducing change; it does not prove personal blame or intent. Team decisions and context remain visible.
- An AI token allowance constrains future assistant work. Exhaustion does not stop the product unless that product separately depends on a runtime AI service with its own quota.
- Context limits, rate limits and spending limits are distinct conditions with distinct remedies.
- A force push can rewrite shared branch history; recovery and protected-branch rules matter. It does not magically delete every repository copy.
- Coffee gives temporary relief, not infinite energy. High stress reduces capacity without manufacturing invisible mistakes in otherwise correct player actions.
- Lasting fixes retire matching failure conditions. New incidents require new causes or explicitly documented regressions.

Content review must check each scenario's technical claims against appropriate primary documentation before implementation. Do not repeat technically wrong jokes from the original brainstorm: for example, a broad SELECT reads data; an unscoped UPDATE or DELETE can modify or remove it. A missing JavaScript semicolon is not a universal outage cause.

## 4. Connected story engine

The persistent record contains career milestones, companies, relationships, promises, releases, defects, safeguards and notable decisions. Each consequence stores its originating event and evidence. Dialogue references only established facts the speaker could know.

Each authored story template specifies eligibility, cast, opening scene, discoverable clues, available actions, prerequisites, outcomes, follow-ups, cooldown and resolution conditions. Scenes can vary by product, company culture and relationships while retaining a consistent technical cause.

The director selects only eligible stories. It balances current workload, unresolved threads, recent categories and intensity. At most one major crisis runs at a time in the first version. Repeated flavour scenes have a three-shift cooldown; resolved named incidents cannot recur without a newly recorded cause. If no major story fits, choose routine work, mentoring, celebration or recovery rather than inventing a contradiction.

Seeded outcomes and an ordered action log make a shift reproducible for debugging. Uncertainty represents concealed but discoverable conditions, not arbitrary punishment. Recaps reveal enough evidence to connect choices to outcomes.

“Never ending” means continuing simulation without a forced final chapter. Authored content is finite. Variations and future content packs extend variety; the design does not promise infinitely unique writing. Old inactive companies advance through bounded summary events between chapters, not expensive continuous simulation.

## 5. Opening cast and story

Start at a fictional Malaysian software agency maintaining a small online ordering product. A major customer demo is approaching. Company and character names can be chosen during content production.

Recurring cast: a PM trying to retain a customer; QA who knows the customer workflows; a senior who understands why the workaround exists; a junior eager to use AI; and an operations colleague concerned about recovery. Each needs a personal goal, useful expertise, boundaries and opportunities to be right. No role exists solely to obstruct players.

Opening arc:
1. **Five-minute setup:** documentation references obsolete configuration. Investigate and repair onboarding; documenting the remedy helps later teammates.
2. **Small change only:** discounts must exclude selected items. The team can clarify, reduce scope, implement or knowingly defer an edge case.
3. **AI will make us faster:** an assistant offers a plausible patch. Reviewing its assumptions can save time; accepting it blindly may miss exclusions.
4. **Demo day:** test evidence, customer commitments and release readiness determine sensible choices. An honest delay or reduced scope can succeed.
5. **After the demo:** celebrate, handle a specific customer report, mentor someone or improve safeguards according to actual history.

Example causal branch: missing exclusion logic → discount applied to an excluded item → customer report → mitigation using a feature flag → corrected validation and regression test. Budget exhaustion may complicate investigation but is not the cause of the pricing defect. If QA catches the issue, this branch never becomes a production incident.

## 6. Meme catalogue with playable causes

| Situation | Evidence and choice | Payoff or consequence |
|---|---|---|
| Works on my machine | Compare local and deployment configuration | Correct configuration resolves the mismatch |
| Just one small change | Ask for acceptance criteria before promising a date | Clear scope prevents later surprises |
| Token gone | Preview assistant request cost and remaining team allowance | Narrow the task or investigate manually |
| Context full | Inspect the assistant's retained brief | Restore missing constraints with a concise handover |
| AI fixed the tests | Review a patch that removes a meaningful assertion | Reject it or ship with explicitly reduced coverage |
| Agent loop | Observe repeated edits that undo each other | Stop, narrow scope or spend more allowance |
| Vibe-coded demo | Compare happy-path demo with actual requirements | Prototype is useful but needs production work |
| Rate limited | Recognize a retry window rather than a money problem | Do other work instead of repeatedly retrying |
| LGTM | Approve a diff quickly or inspect the risky part | Review can catch a concrete defect |
| Nit: | Separate cosmetic feedback from a blocking issue | Negotiate review priorities |
| Cannot reproduce | Request exact data and environment | Reproduce and test the reported condition |
| Flaky CI | Inspect shared test state or timing | Fix instability instead of trusting a lucky rerun |
| Dependency surprise | Read the changed contract and dependency graph | Pin temporarily or adapt deliberately |
| TODO: temporary | Discover a workaround with a real historical reason | Replace it safely or document its limits |
| Blame reveals you | Trace an old trade-off through career history | Own it, explain context and repair it |
| DNS again | Use evidence distinguishing name resolution from service failure | Correct diagnosis prevents useless restarts |
| Timezone bug | Compare stored instants with displayed local dates | Repair a boundary condition with a regression case |
| Cache invalidation | Compare origin and cached response versions | Correct invalidation solves the stale result |
| Missing WHERE | Preview affected rows for a simulated data mutation | Transaction/backup precautions change recoverability |
| Interview versus reality | Solve an interview challenge, then meet the real product | Discover the gap through onboarding story |
| Greenfield promise | Find migration adapters and old dependencies | Choose whether to challenge the recruiting pitch |
| Former coworker's quick question | An old system needs context | Boundaries, documentation and goodwill affect follow-ups |

This catalogue is the broader content backlog, not the first prototype's feature list. Use callbacks sparingly. No exact joke line repeats in consecutive shifts. Slang is character-specific and understandable from context; humour comes from situations, not stereotypes.

## 7. Solo, co-op and persistence rules

Both modes use the same authoritative simulation and content. Solo adds NPC coverage rather than forcing one player through four simultaneous jobs. Workload is selected at shift start for the active human count. Joining later fills capacity without spawning surprise deadlines.

Responsibilities grant useful tools, not exclusive permission to progress the story. Duplicate roles are allowed; essential uncovered tasks receive NPC coverage. NPC work shows a queue, estimated completion and understandable result. A player can take over; ownership transfer cancels the old pending action atomically to prevent duplicate results.

Co-op supports private invitation rooms, quick pings, text chat and a shared decision history. Built-in voice and public matchmaking are later options. Players can use external voice without gameplay depending on it.

The simulation server owns time, budgets, release state and outcomes. Clients request actions; they cannot author results. Simultaneous edits use version checks. Conflicting release attempts receive a clear stale-state response. Command identifiers prevent repeated network delivery from charging tokens or applying fixes twice.

Disconnect: retain the player's role for 60 seconds, then let an NPC cover essential work. Rejoining restores the current shared state and removes NPC ownership safely. If everyone leaves, pause and save. The room creator disconnecting does not end a session while others remain. Reconnection after a service interruption restores the latest durable checkpoint and ordered accepted events.

Solo pauses during substantial reading and decisions. Co-op offers a shared pause requiring all connected humans; reading alone never pauses everyone unexpectedly. Critical passages are concise, available in the journal and untimed until acknowledged by the responsible player. Hands-on tasks otherwise use shared simulation time.

Each campaign owns its company and career history, with individual player records within that campaign. A solo campaign can admit friends and later continue solo. Disconnected players receive a recap on return. No cross-campaign import of money or mutable relationship state in the first release.

## 8. Careers and job hopping

Career chapter transitions offer staying, negotiating or applying elsewhere. Skills, relationships and milestones survive moves. Salary is fictional progression, not the sole score. Healthier workplaces, mentoring and technical mastery offer worthwhile paths alongside compensation.

Company archetypes: agency, early startup, growing product company, enterprise and AI startup. Each combines a distinct culture, technical situation and recurring cast. Companies are not all secretly dysfunctional.

Co-op has one active workplace. A move requires agreement of all connected humans between shifts; a tie or refusal keeps the current workplace. Absent teammates do not permanently block progress but get an explicit history entry describing the move. Solo decides directly. Later design may add stronger campaign membership controls if playtests show a need.

Handover quality influences plausible future relationships. Leaving itself is not punished. Former companies retain summary history, allowing referrals, reunion scenes or consulting callbacks only when supported by recorded events.

## 9. Visual and interaction direction

Simple stylized office geometry, readable silhouettes and restrained animation. Functional panels show current objective, shift time, energy/stress, release health and relevant alerts. A shared AI budget appears when relevant rather than competing with every other statistic permanently.

Workstation UI should remain crisp, with an accessible screen-focused presentation while seated. Do not rely on tiny text rendered onto a distant 3D monitor. Include text scaling, reduced camera motion, subtitles and non-colour-only status cues. Original art and writing establish a distinct identity.

First target: desktop keyboard/mouse at 1280×720 and larger. Chrome, Edge and Firefox form the initial verification matrix; Safari support must be validated before advertised. Low graphics mode and legible UI take priority over advanced lighting. Performance target: at least 30 fps on an agreed integrated-graphics test device; selecting and measuring that device belongs to the implementation feasibility task.

## 10. Architecture boundaries

This is a conceptual architecture, not a selected dependency or hosting stack.

1. Simulation: validates actions, applies state changes and emits events; independent of rendering.
2. Story/content: evaluates story prerequisites and maps established state to scenes; cannot bypass simulation rules.
3. Session service: membership, shared clock, input ordering and state delivery.
4. Persistence: versioned campaign snapshots plus accepted event history; archives old detail while preserving facts needed for callbacks.
5. Office client: movement, camera and interactions; sends commands and displays authoritative state.
6. Workstation client: tickets, evidence, changes, testing and releases; uses the same commands as office interactions.
7. Content validation tools: check missing references, impossible prerequisites, unreachable outcomes and technical scenario expectations.

Data flow: player intent → session validation → simulation transition → durable event → broadcast state → story eligibility evaluation → next authored scene. Random draws are seeded and recorded. Save errors prevent acknowledgement of durable consequential actions; the UI reports pending/retry state without pretending success.

The current workspace is an existing Next.js portfolio, not an approved location for replacing the product. Save planning documents here only. Select a separate game project location and runtime at implementation planning. Read the installed Next.js guides before any Next.js code changes. No dependencies or application files are changed by this design task.

## 11. Phased roadmap and completion gates

| Phase | Deliverable | Completion gate |
|---|---|---|
| 1. Playable story slice | One agency office, all four responsibilities, solo/NPC coverage and private 1–4-player rooms; one discount-feature shift with configuration and AI-review events | Solo and co-op can finish; catch, ship, mitigate and delay paths work; all clients agree on consequences |
| 2. Persistent opening arc | Five connected shifts, cast relationships, company journal, save/reconnect and consequence callbacks | Prior decisions reliably change later scenes; fixed root causes stay fixed |
| 3. Continuing workplace | Story director, routine work, recovery scenes and expanded meme content | A 20-shift scripted test avoids invalid callbacks and narrative dead ends; playtests assess repetition separately |
| 4. Career mobility | A second contrasting employer, recruiting, handovers and moves; preserved career/company records | Solo and group moves preserve history and produce appropriate callbacks |
| 5. Content expansion | Additional company archetypes, role specializations and authored arcs | Add content through validated definitions without rewriting core simulation |

The first playable build includes solo and co-op; the full ongoing-career promise requires phases 1–4. Do not market the one-shift prototype as the completed endless game. No calendar estimate is claimed before implementation scope, art availability and networking feasibility are assessed.

Decompose detailed implementation planning by phase. Phase 1 gets its own implementation plan; later phases retain roadmap-level scope until evidence from playtests informs them.

## 12. Verification and success criteria

Simulation checks: configuration mismatch diagnosis; correct discount exclusions; test coverage versus hidden defects; token accounting; rejected unaffordable requests; compatible rollback; debt resolution; deterministic replay and cause-linked recaps.

Story checks: prerequisites and knowledge boundaries; no reference to events that never occurred; repaired defects do not recur without new causes; cooldown and crisis limits; quiet fallback stories; a player can decline or delay without deadlocking the career.

Multiplayer checks: duplicate roles; solo essential-task coverage; simultaneous release commands; duplicate delivery; disconnect during an AI request or handoff; reconnect after persistence recovery; shared pause and campaign moves.

Experience checks: enter/exit seated mode without lost tasks; keyboard focus stays in the correct layer; readable text at the minimum viewport; returning players understand the recap; movement never blocks essential interactions permanently.

Initial formative playtest: at least two solo runs and two co-op runs, including a non-developer. Target: each participant can explain one decision and its consequence; no participant is forced into avoidable inactivity longer than 60 seconds; each group recalls a story or joke and identifies a reason to play another shift. Record failures and revise before expanding content. These are design targets, not validated results.

Main risks: content volume, repetition, multiplayer recovery, idle roles and unclear causality. Mitigate through the small shared product, visible evidence, generalist fallback actions, durable event records and early mixed-audience playtests. Visual polish follows demonstrated enjoyment.
