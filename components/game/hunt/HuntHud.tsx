"use client";

import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import { useGarageStore } from "../garage/useGarageStore";
import { hudInterval, writeText } from "../ui/hudWrite";
import { HIGH_BEAM } from "../ui/highBeamSign";
import { useTouch } from "../ui/useTouch";
import { useQuality } from "../graphics/useGraphicsStore";
import { useGameStore } from "../stores/useGameStore";
import menu from "../ui/menu.module.css";
import { FLASHES } from "./hunter";
import { answersHunt, goAgain, hunt, leaveHunt, startHunt, useHuntStore } from "./huntControl";
import { inWords } from "./huntSaves";
import { overWords, type OverButton } from "./huntWords";
import type { Night } from "./nights";
import styles from "./HuntHud.module.css";

// A button that keeps the focus would take the next press of Space, which is the handbrake.
// A browser makes no click of a second finger while the first holds a pad.
const onLift = (run: () => void) => (event: PointerEvent) => { if (event.pointerType === "touch") run(); };
const keepFocus = (event: MouseEvent) => event.preventDefault();

/** What to press for the high beam. */
function useBeamKey() {
  const touch = useTouch(), controller = useGameStore(state => state.controllerConnected);
  return controller ? "L3" : touch ? null : "F";
}

type Danger = ReturnType<typeof useHuntStore.getState>["danger"];

function Running({ danger, flashes }: { danger: Danger; flashes: number }) {
  const left = useRef<HTMLElement>(null), { effects } = useQuality(), key = useBeamKey();
  useEffect(() => {
    const interval = hudInterval(effects);
    let frame = 0, writtenAt = -Infinity;
    const write = (now: number) => {
      frame = requestAnimationFrame(write);
      if (now - writtenAt < interval - 4) return;
      writtenAt = now;
      writeText(left.current, inWords(hunt.left));
    };
    frame = requestAnimationFrame(write);
    return () => cancelAnimationFrame(frame);
  }, [effects]);
  return <>
    <div className={styles.top}>
      <p className={styles.left}><strong ref={left} /> <span>to the resort</span></p>
      <p className={styles.flashes}>
        <span className="sr-only">{flashes} of {FLASHES} flashes left</span>
        {Array.from({ length: FLASHES }, (_, i) => <svg key={i} viewBox="0 0 28 26" aria-hidden="true" data-used={i >= flashes || undefined}><path d={HIGH_BEAM} /></svg>)}
      </p>
    </div>
    {danger && <p key={danger} className={styles.danger} data-calm={danger === "wait" || undefined} data-front={danger === "front" || undefined}>
      {danger === "wait" ? "Behind you. Hold your lane" : danger === "dodge" ? "Change lanes!" : flashes ? <>Flash it! {key ? <kbd>{key}</kbd> : "Lamp button"}</> : "Steer round it!"}
    </p>}
  </>;
}

function Read({ night }: { night: Night }) {
  const key = useBeamKey();
  return <section className={styles.read} aria-label="How the hunt works">
    <h2>Night {night}</h2>
    <p>Reach the resort before it reaches you.</p>
    <p>If the Yellow Car touches you, it is over. Watch the mirror.</p>
    <p><strong>Behind you:</strong> when its horn sounds, change lanes.</p>
    <p><strong>In front:</strong> {key ? <>press <kbd>{key}</kbd></> : "press the lamp button"} to drive it away with your high beam. You have {FLASHES} flashes.</p>
    {night === 3 && <p>When it passes you, it may come straight back.</p>}
  </section>;
}

function Over({ caught }: { caught: boolean }) {
  const { night, saves, newBest, opened, closest, firstTime } = useHuntStore();
  const car = useGarageStore(({ build }) => build.car);
  const touch = useTouch(), controller = useGameStore(state => state.controllerConnected);
  const [yes, no] = controller ? ["R3", "L3"] : touch ? [null, null] : ["J", "N"];
  const { title, lines, buttons } = overWords({
    caught, night, car, newBest, opened, closest, firstTime, left: hunt.left, seconds: hunt.seconds, best: saves.best[night]?.[car],
    // Nothing is nearer than an escape.
    nearest: saves.escaped.includes(night) ? undefined : saves.nearest[night],
  });
  const choices: Record<OverButton, { name: string; run: () => void }> = {
    next: { name: `Night ${opened}`, run: goAgain },
    again: { name: "Go again", run: () => startHunt(night) },
    leave: { name: "Keep driving", run: leaveHunt },
  };
  return <div className={`${styles.over} ${caught ? styles.black : ""}`}>
    <section className={styles.card} aria-label="Result of the hunt">
      <h2>{title}</h2>
      {/* After a first escape the second line is news, else it only compares. */}
      {lines.map((line, i) => <p key={line} className={i && !firstTime ? styles.small : undefined}>{line}</p>)}
      <div className={styles.choices}>
        {buttons.map((button, i) => {
          const { name, run } = choices[button], sign = i === 0 ? yes : button === "leave" ? no : null;
          // A thumb may still be on its way to the lamp button. The keys wait just as long.
          const answer = () => { if (answersHunt()) run(); };
          return <button key={button} type="button" className={`${menu.button} ${i ? "" : menu.primary}`} onMouseDown={keepFocus} onPointerUp={onLift(answer)} onClick={answer}>{sign && <kbd>{sign}</kbd>}{name}</button>;
        })}
      </div>
    </section>
  </div>;
}

/** Everything of the hunt on the driving screen. The keys J and N are heard in race/useRaceKeys.ts. */
export function HuntHud() {
  const { view, danger, flashes, night, opened } = useHuntStore(), over = view === "caught" || view === "escaped";
  const news = over ? (view === "caught" ? `It got you, ${inWords(hunt.left)} from the resort.` : `You made it to the resort.${opened ? ` Night ${opened} is open.` : ""}`) : danger === "dodge" ? "Change lanes!" : danger === "wait" ? "It is right behind you." : danger === "front" ? "It is in front of you." : "";
  return <>
    <p className="sr-only" role="status">{news}</p>
    {view === "ready" && <Read night={night} />}
    {view === "running" && <Running danger={danger} flashes={flashes} />}
    {over && <Over caught={view === "caught"} />}
  </>;
}
