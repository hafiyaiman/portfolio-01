"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronRight, Flag, Gamepad2, Play, Settings, Trophy, Users, Wrench, type LucideIcon } from "lucide-react";
import { useGarageStore } from "../garage/useGarageStore";
import type { CarId } from "../garage/catalog";
import { LoadBoundary } from "../models/LoadBoundary";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { openRace, shownCar, useRaceChoice } from "../race/raceChoice";
import { RaceInvitation } from "../race/RaceInvitation";
import { othersRace, useRaceStore } from "../race/useRaceStore";
import { useGameStore } from "../stores/useGameStore";
import { CarField } from "./CarField";
import { homeBadge } from "./friendsRows";
import { HomeScreenTip } from "./HomeScreenTip";
import { Logo } from "./Logo";
import { MapCredits } from "./MapCredits";
import { MenuScreens } from "./MenuScreens";
import { MenuStatus } from "./MenuStatus";
import { led, openScreen, useMenu, type Screen } from "./menuStore";
import { continueDriving, homeLead, playSolo, useStage } from "./stage";
import { followPointer, useMenuKeys } from "./useMenuKeys";
import menu from "./menu.module.css";
import styles from "./StartScreen.module.css";

const CarStage = dynamic(() => import("../garage/CarStage"), { ssr: false });

/** The player's own car, sliding in as soon as it is there. */
function Hero({ raceCar }: { raceCar?: CarId }) {
  const saved = useGarageStore(state => state.build.car);
  const car = raceCar ?? saved;
  const [shown, setShown] = useState<string>();
  return <div key={car} className={`${styles.hero} ${shown === car ? styles.here : ""}`} aria-hidden="true">
    <LoadBoundary files={[]}><CarStage previewCar={car} onShown={() => setShown(car)} /></LoadBoundary>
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
  const go = (title: string, Icon: LucideIcon, opens: Screen | "workshop", run: () => void) =>
    <button type="button" data-item data-opens={opens} className={`${menu.button} ${styles.go}`} onClick={() => { led(opens); run(); }}>
      <Icon size={21} aria-hidden="true" /> <span>{title}</span>
    </button>;
  return <div ref={root} className={`${styles.content} ${entering ? styles.entering : ""}`} onMouseMove={followPointer}>
    <div className={styles.invitation}><RaceInvitation /></div>
    <MenuStatus />
    <Logo className={styles.name} />
    <div className={styles.home}>
      <button type="button" data-item data-first className={`${menu.button} ${styles.go} ${styles.lead}`} onClick={waiting ? continueDriving : playSolo}>
        <Play size={24} fill="currentColor" aria-hidden="true" />
        <span>{title} <small>{text}</small></span>
        <ChevronRight size={24} aria-hidden="true" />
      </button>
      {go("Race", Flag, "race", () => openRace())}
      {go("Fun Play", Gamepad2, "fun", () => openScreen("fun"))}
      {go("Online Room", Users, "friends", () => openScreen("friends"))}
      {go("Workshop", Wrench, "workshop", onGarage)}
      {go("Leaderboard", Trophy, "leaderboard", () => openScreen("leaderboard"))}
      {go("Settings", Settings, "settings", () => openScreen("settings"))}
      {badge && <p className={`${menu.strip} ${styles.room}`}><Users size={16} aria-hidden="true" /> {badge}</p>}
    </div>
    <CarField className={styles.carPlace} />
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
  const screen = useMenu(({ stack }) => stack.at(-1));
  const racing = screen === "race";
  const car = useRaceChoice(shownCar);
  return <div className={styles.screen}>
    <div className={`${styles.backdrop} ${screen ? styles.eventBackdrop : ""}`} aria-hidden="true"><Hero raceCar={racing ? car : undefined} /></div>
    <MenuScreens root={<Home onGarage={onGarage} />} />
  </div>;
}
