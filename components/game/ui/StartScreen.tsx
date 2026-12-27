"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CAR_IDS, CARS, setupOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { LoadBoundary } from "../models/LoadBoundary";
import { MAX_NAME } from "../multiplayer/protocol";
import { setName } from "../multiplayer/connection";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { Board } from "./Board";
import { HomeScreenTip } from "./HomeScreenTip";
import { MapCredits } from "./MapCredits";
import { Poster } from "./Poster";
import { RacingPauseMenu } from "./RacingPauseMenu";
import { hostOnline, joinOnline, playSolo } from "./stage";
import { useMenuKeys } from "./useMenuKeys";
import menu from "./menu.module.css";
import styles from "./StartScreen.module.css";

const CarStage = dynamic(() => import("../garage/CarStage"), { ssr: false });

function Choice({ title, text, lead, opens, run }: { title: string; text: string; lead?: boolean; opens?: string; run: () => void }) {
  return <button type="button" data-item data-first={lead || undefined} data-opens={opens} className={`${menu.button} ${styles.go} ${lead ? styles.lead : ""}`} onClick={run}>
    <span>{title} <small>{text}</small></span>
    <ChevronRight size={28} aria-hidden="true" />
  </button>;
}

function CarField() {
  const { build, save } = useGarageStore();
  const at = CAR_IDS.indexOf(build.car), { maker, name, engine } = CARS[build.car];
  const turn = (by: number) => save({ ...build, car: CAR_IDS[(at + by + CAR_IDS.length) % CAR_IDS.length] });
  return <fieldset className={styles.cars}>
    <legend className="sr-only">Your car</legend>
    <button type="button" data-item className={`${menu.button} ${styles.turn}`} aria-label="Previous car" onClick={() => turn(-1)}><ChevronLeft size={28} aria-hidden="true" /></button>
    <p className={`${menu.strip} ${styles.car}`} aria-live="polite" aria-atomic="true">
      <span>{maker} {name}</span> <small>{engine.name}, {setupOf(build).name}. Car {at + 1} of {CAR_IDS.length}</small>
    </p>
    <button type="button" data-item className={`${menu.button} ${styles.turn}`} aria-label="Next car" onClick={() => turn(1)}><ChevronRight size={28} aria-hidden="true" /></button>
  </fieldset>;
}

/** The player's own car, sliding in as soon as it is there. */
function Hero() {
  const car = useGarageStore(state => state.build.car);
  const [shown, setShown] = useState<string>();
  return <div key={car} className={`${styles.hero} ${shown === car ? styles.here : ""}`} aria-hidden="true">
    <svg viewBox="0 0 900 420" className={styles.smoke}>
      <pattern id="smoke-dots" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="8" cy="8" r="4.5" fill="#ff8f6b" /></pattern>
      {[0, 1].map(top => <g key={top} fill={top ? "url(#smoke-dots)" : "#fff1dc"}>
        <circle cx="560" cy="300" r="78" /><circle cx="650" cy="262" r="92" /><circle cx="742" cy="226" r="84" /><circle cx="820" cy="258" r="96" /><circle cx="700" cy="318" r="80" /><circle cx="860" cy="330" r="82" />
      </g>)}
    </svg>
    <div className={styles.shade} />
    <LoadBoundary files={[]}><CarStage onShown={() => setShown(car)} /></LoadBoundary>
  </div>;
}

function NameField() {
  const name = useRoomStore(state => state.name);
  const [text, setText] = useState<string | null>(null);
  return <label className={menu.label}>Your name
    <input data-item className={`${menu.field} ${styles.field}`} value={text ?? name} maxLength={MAX_NAME} autoComplete="off" spellCheck={false} enterKeyHint="done"
      onChange={event => setText(event.target.value)}
      // An empty name keeps the old one.
      onBlur={() => { if (text !== null) setName(text); setText(null); }}
      onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
  </label>;
}

function JoinForm() {
  const field = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState(false);
  const join = (event: FormEvent) => {
    event.preventDefault();
    if (joinOnline(field.current!.value)) return;
    setProblem(true);
    field.current!.focus();
  };
  return <form onSubmit={join} noValidate>
    <label className={menu.label} htmlFor="invite">Invite link from a friend</label>
    <div className={styles.join}>
      <input ref={field} id="invite" data-item className={`${menu.field} ${styles.field}`} autoComplete="off" autoCapitalize="off" spellCheck={false} inputMode="url" enterKeyHint="go"
        placeholder="Paste the link" aria-invalid={problem} aria-describedby="invite-problem" onChange={() => setProblem(false)} />
      <button type="submit" data-item className={menu.button}>Join</button>
    </div>
    <p id="invite-problem" role="alert" className={menu.problem}>{problem && "This is not a complete invite link. Ask your friend to copy it again."}</p>
  </form>;
}

type View = "home" | "online" | "leaderboard" | "settings";
/** The button that led away from the start, to come back to. The workshop takes the whole screen in between. */
let used: "online" | "leaderboard" | "settings" | "workshop" | undefined;

/** The first screen of the game. The mountain is only built after a choice. */
export function StartScreen({ onGarage }: { onGarage: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>("home");
  const home = useCallback(() => setView("home"), []);
  // The settings have keys of their own.
  useMenuKeys(root, view === "online" ? home : undefined);

  useEffect(() => {
    const find = (what: string) => root.current?.querySelector<HTMLElement>(what);
    (find(`[data-opens=${used}]`) ?? find("[data-first]"))?.focus({ preventScroll: true });
  }, [view]);
  const open = (next: "online" | "leaderboard" | "settings" | "workshop") => {
    used = next;
    if (next === "workshop") onGarage();
    else setView(next);
  };

  // Yellow follows the pointer as well as the keys, so that there is always one answer to what Enter does.
  const point = ({ target }: MouseEvent) => {
    if (!(document.activeElement instanceof HTMLInputElement)) (target as Element).closest<HTMLElement>("button[data-item]")?.focus({ preventScroll: true });
  };

  return <div className={styles.screen} data-view={view}>
    <div className={styles.backdrop}><Poster><div className={styles.ground} /></Poster><Hero /></div>
    {view === "settings" || view === "leaderboard" ? <RacingPauseMenu onClose={home} leaderboard={view === "leaderboard"} /> : <div ref={root} className={styles.content} onMouseMove={point}>
      {view === "online"
        ? <Board key="online" className={styles.sign} title="Play online" about="Drive the same mountain with up to seven friends." leave={{ label: "Back to the start", run: home, back: true }}>
          <div className={styles.online}>
            <NameField />
            <Choice lead title="Create a room" text="You get a link to send to your friends." run={hostOnline} />
            <JoinForm />
          </div>
        </Board>
        : <>
          <h1 className={styles.name}><span>Genting</span> <span>Drift</span></h1>
          <div className={styles.home}>
            <Choice lead title="Play solo" text="Just you and the mountain." run={playSolo} />
            <Choice title="Play online" text="Create a room or join a friend." opens="online" run={() => open("online")} />
            <Choice title="Workshop" text="Setup, paint and parts." opens="workshop" run={() => open("workshop")} />
            <Choice title="Leaderboard" text="The best times and drifts." opens="leaderboard" run={() => open("leaderboard")} />
            <Choice title="Settings" text="Graphics, sound and controls." opens="settings" run={() => open("settings")} />
          </div>
          <CarField />
          <HomeScreenTip className={`${menu.strip} ${styles.tip}`} />
        </>}
      <footer className={styles.footer}>
        <Link href="/" className={menu.link}>Exit to portfolio</Link>
        <a href="/models/CREDITS.md" target="_blank" rel="noreferrer" className={menu.link}>Credits</a>
        <MapCredits className={menu.credits} />
      </footer>
    </div>}
  </div>;
}
