"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Users } from "lucide-react";
import { CAR_IDS, CARS, setupOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { LoadBoundary } from "../models/LoadBoundary";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { openRace } from "../race/raceChoice";
import { RaceInvitation } from "../race/RaceInvitation";
import { othersRace, useRaceStore } from "../race/useRaceStore";
import { useGameStore } from "../stores/useGameStore";
import { homeBadge } from "./friendsRows";
import { HomeScreenTip } from "./HomeScreenTip";
import { MapCredits } from "./MapCredits";
import { MenuScreens } from "./MenuScreens";
import { led, openScreen, useMenu, type Screen } from "./menuStore";
import { Poster } from "./Poster";
import { continueDriving, homeLead, playSolo, useStage } from "./stage";
import { followPointer, useMenuKeys } from "./useMenuKeys";
import menu from "./menu.module.css";
import styles from "./StartScreen.module.css";

const CarStage = dynamic(() => import("../garage/CarStage"), { ssr: false });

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

/** Home slides in once. Coming back to it must not make anyone wait. */
let seen = false;

/** Home. The mountain is only built once the player drives, and a run that was left waits here. */
function Home({ onGarage }: { onGarage: () => void }) {
  const root = useRef<HTMLDivElement>(null), [entering] = useState(!seen);
  const waiting = useStage(state => state.waiting), startPoint = useGameStore(state => state.startPoint);
  const raceOn = useRaceStore(othersRace), badge = useRoomStore(room => homeBadge(room, raceOn));
  const { title, text } = homeLead({ waiting, startPoint });
  useMenuKeys(root);
  useEffect(() => {
    const find = (what: string) => root.current?.querySelector<HTMLElement>(what);
    (find(`[data-opens=${useMenu.getState().used}]`) ?? find("[data-first]"))?.focus({ preventScroll: true });
    seen = true;
  }, []);
  const go = (title: string, opens: Screen | "workshop", run: () => void) => <button type="button" data-item data-opens={opens} className={`${menu.button} ${styles.go}`} onClick={() => { led(opens); run(); }}>{title}</button>;
  return <div ref={root} className={`${styles.content} ${entering ? styles.entering : ""}`} onMouseMove={followPointer}>
    <div className={styles.invitation}><RaceInvitation /></div>
    <h1 className={styles.name}><span>Genting</span> <span>Drift</span></h1>
    <div className={styles.home}>
      <button type="button" data-item data-first className={`${menu.button} ${styles.go} ${styles.lead}`} onClick={waiting ? continueDriving : playSolo}>
        <span>{title} <small>{text}</small></span>
        <ChevronRight size={28} aria-hidden="true" />
      </button>
      {go("Race", "race", () => openRace())}
      {go("Friends", "friends", () => openScreen("friends"))}
      {go("Workshop", "workshop", onGarage)}
      {go("Leaderboard", "leaderboard", () => openScreen("leaderboard"))}
      {go("Settings", "settings", () => openScreen("settings"))}
      {badge && <p className={`${menu.strip} ${styles.room}`}><Users size={16} aria-hidden="true" /> {badge}</p>}
    </div>
    <CarField />
    <HomeScreenTip className={`${menu.strip} ${styles.tip}`} />
    <footer className={styles.footer}>
      <Link href="/" className={menu.link}>Exit to portfolio</Link>
      <a href="/models/CREDITS.md" target="_blank" rel="noreferrer" className={menu.link}>Credits</a>
      <MapCredits className={menu.credits} />
    </footer>
  </div>;
}

/** The first screen of the game, and the hub of its menus. */
export function StartScreen({ onGarage }: { onGarage: () => void }) {
  return <div className={styles.screen}>
    <div className={styles.backdrop}><Poster><div className={styles.ground} /></Poster><Hero /></div>
    <MenuScreens root={<Home onGarage={onGarage} />} />
  </div>;
}
