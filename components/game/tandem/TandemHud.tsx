"use client";

import { useEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useQuality } from "../graphics/useGraphicsStore";
import race from "../race/RaceHud.module.css";
import { useGameStore } from "../stores/useGameStore";
import { hudInterval, writeText } from "../ui/hudWrite";
import menu from "../ui/menu.module.css";
import { useTouch } from "../ui/useTouch";
import { LEVEL_NAMES, TARGETS } from "./levels";
import { acceptFriend, leaveTandem, onward, tandem, useTandemStore } from "./tandemControl";
import { tandemSign } from "./TandemSound";
import { hintFor, inPoints, resultWords, roleWords } from "./tandemWords";
import styles from "./TandemHud.module.css";

// A button that keeps the focus would take the next press of Space, which is the handbrake.
const keepFocus = (event: MouseEvent) => event.preventDefault();
/** A browser makes no click of a second finger while the first holds a pad. */
const onLift = (run: () => void) => (event: PointerEvent) => { if (event.pointerType === "touch") run(); };
/** A new hint stays at least this long, or it would flicker. */
const HINT_FOR = 400;

function useKeyHints(): [yes: string | null, no: string | null] {
  const touch = useTouch(), controller = useGameStore(state => state.controllerConnected);
  return controller ? ["R3", "L3"] : touch ? [null, null] : ["J", "N"];
}
function Choice({ yes, hint, run, children }: { yes?: boolean; hint: string | null; run: () => void; children: ReactNode }) {
  return <button type="button" className={`${menu.button} ${race.choice} ${yes ? menu.primary : ""}`} onMouseDown={keepFocus} onPointerUp={onLift(run)} onClick={run}>{hint && <kbd className={race.hint}>{hint}</kbd>}{children}</button>;
}

function Running({ waiting }: { waiting: boolean }) {
  const { role, run, points, partner } = useTandemStore(), { effects } = useQuality(), before = points[0] ?? 0;
  const total = useRef<HTMLElement>(null), build = useRef<HTMLSpanElement>(null), sign = useRef<HTMLDivElement>(null), hint = useRef<HTMLParagraphElement>(null), meter = useRef<HTMLDivElement>(null), fill = useRef<HTMLElement>(null), words = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const interval = hudInterval(effects);
    let frame = 0, writtenAt = -Infinity, hintAt = -Infinity, said = "";
    const write = (now: number) => {
      frame = requestAnimationFrame(write);
      if (now - writtenAt < interval - 4) return;
      writtenAt = now;
      const { judge } = tandem, countdown = tandemSign();
      writeText(sign.current, countdown ?? "");
      writeText(total.current, inPoints(before + (judge?.points ?? 0)));
      writeText(build.current, `x${(judge?.build ?? 1).toFixed(1)}`);
      if (!judge) return;
      const { close, both, gap, slides, push, off, driving } = judge.last, next = hintFor({ gap, ownSlide: slides[role === "lead" ? 0 : 1], push, off, driving });
      if (next !== said && now - hintAt > HINT_FOR) { said = next; hintAt = now; writeText(hint.current, next); }
      if (fill.current) fill.current.style.scale = `${close.toFixed(3)} 1`;
      if (meter.current) meter.current.dataset.on = String(both > 0.5 && close > 0.6);
      const gone = !waiting && countdown === null;
      if (words.current && words.current.hidden !== gone) words.current.hidden = gone;
    };
    frame = requestAnimationFrame(write);
    return () => cancelAnimationFrame(frame);
  }, [effects, role, before, waiting]);
  const [title, text] = roleWords(role), target = partner?.kind === "computer" ? TARGETS[partner.level] : null;
  return <>
    <div className={race.clock}>
      <strong ref={total}>0</strong>
      <span>{target ? `of ${inPoints(target)}, ` : ""}run {(run - 1) % 2 + 1} of 2, <b ref={build} className={styles.build}>x1.0</b></span>
      <div ref={meter} className={styles.meter} aria-hidden="true"><i ref={fill} /></div>
      <p ref={hint} className={styles.hint} aria-hidden="true" />
    </div>
    <div ref={words} className={styles.role}>
      <h2>{title}</h2>
      <p>{text}</p>
      {waiting && partner?.kind === "friend" && <p>Waiting for {partner.name}</p>}
    </div>
    <div ref={sign} className={`${race.sign} ${styles.sign}`} aria-hidden="true" />
  </>;
}

function Between() {
  const { points, role } = useTandemStore();
  return <section className={race.popup} aria-label="After the first run">
    <div className={race.words}><p className={race.title}>{inPoints(points[0])} points in the first run</p><p className={race.small}>{role === "chase" ? "Now you lead." : "Now you chase."} Back to the start line.</p></div>
  </section>;
}

function Result() {
  const { partner, result, points, run, saves, again } = useTandemStore(), [yes, no] = useKeyHints();
  if (!partner || !result) return null;
  const target = partner.kind === "computer" ? TARGETS[partner.level] : null, { title, line } = resultWords({ ...result, target, name: partner.name, before: saves.beaten.length < 3 });
  // Who led first keeps on doing so, because the runs of a pair count from there.
  const { role } = useTandemStore.getState(), names = role === "lead" ? ["Chasing", "Leading"] : ["Leading", "Chasing"];
  return <section className={race.result} aria-label="Result of the tandem">
    <h2>{title}</h2>
    <p className={race.small}>{line}{result.newBest && target !== null ? " Your best against this driver." : ""}</p>
    <div className={race.own}>
      <p className={race.big}>{inPoints(result.points)}{target !== null && <span> of {inPoints(target)}</span>}</p>
      <ol className={race.places} aria-label="Points by run">
        {points.map((p, i) => <li key={`${run}-${i}`} className={styles.row}><span>{i + 1}</span><span>{names[i]}</span><span>{inPoints(p)}</span></li>)}
      </ol>
      <p className={race.small}>{result.marks} of 8 zones and clips filled.</p>
    </div>
    <div className={race.choices}>
      <Choice yes={!again.own} hint={yes} run={onward}>{again.own ? `Waiting for ${partner.name}` : result.opened ? `Drive with ${LEVEL_NAMES[result.opened]}` : again.partner ? `${partner.name} wants to go again` : "Go again"}</Choice>
      <Choice hint={no} run={() => leaveTandem()}>Keep driving</Choice>
    </div>
  </section>;
}

/** Everything of a tandem on the driving screen. J and N are heard in race/useRaceKeys.ts. */
export function TandemHud() {
  const { view, partner, note, result, role, points } = useTandemStore(), [yes, no] = useKeyHints();
  const news = note ?? (view === "invited" ? `${partner?.name} asks you to drive a tandem.${yes ? ` Press ${yes} to join, ${no} for not now.` : ""}`
    : view === "ready" ? roleWords(role).join(". ") : view === "between" ? `${inPoints(points[0])} points in the first run.`
    : view === "result" && result ? `${inPoints(result.points)} points over both runs.` : "");
  return <>
    <p className="sr-only" role="status">{news}</p>
    {note && view === "off" && <p className={styles.note} aria-hidden="true">{note}</p>}
    {view === "invited" && <section className={race.popup} aria-label="Invitation to a tandem">
      <div className={race.words}><p className={race.title}>{partner?.name} asks for a tandem</p><p className={race.small}>Two runs on the resort roof, door to door, in the S15.</p></div>
      <div className={race.choices}><Choice yes hint={yes} run={acceptFriend}>Join</Choice><Choice hint={no} run={() => leaveTandem()}>Not now</Choice></div>
    </section>}
    {view === "asking" && <section className={race.popup} aria-label="Tandem">
      <div className={race.words}><p className={race.title}>Waiting for {partner?.name}</p></div>
      <div className={race.choices}><Choice hint={no} run={() => leaveTandem()}>Cancel</Choice></div>
    </section>}
    {(view === "starting" || view === "ready" || view === "running") && <Running waiting={view === "starting"} />}
    {view === "between" && <Between />}
    {view === "result" && <Result />}
  </>;
}
