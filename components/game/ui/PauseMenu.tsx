"use client";

import { ChevronRight } from "lucide-react";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { joinFromMenu } from "../race/answerInMenu";
import { openRace } from "../race/raceChoice";
import { leaveHunt, startHunt, useHuntStore } from "../hunt/huntControl";
import { EVENTS } from "../race/raceText";
import { isSolo, useRaceStore, viewOf } from "../race/useRaceStore";
import { RACE_ROUTES } from "../multiplayer/raceRoutes";
import { useGameStore } from "../stores/useGameStore";
import { MenuScreen, resume } from "./MenuScreen";
import { led, openScreen, useMenu } from "./menuStore";
import { pauseButtons, restartRace, type PauseButton } from "./pauseButtons";
import { goHome } from "./stage";
import menu from "./menu.module.css";
import layout from "./MenuLayout.module.css";
import styles from "./Screens.module.css";

const recover = () => {
  useGameStore.getState().resetInPlace();
  resume();
};
const RUN: Record<PauseButton, () => void> = {
  resume, join: joinFromMenu, recover, race: () => openRace(), car: () => openScreen("car"), home: goHome,
  restart: () => openScreen("restart"), leave: () => openScreen("leave"), friends: () => openScreen("friends"), settings: () => openScreen("settings"),
  "restart-race": () => { restartRace(); resume(); },
  "hunt-again": () => { startHunt(); resume(); }, "hunt-leave": () => { leaveHunt(); resume(); },
};
const NAMES: Record<Exclude<PauseButton, "resume">, string> = {
  join: "Join race", race: "Race", car: "Change car", restart: "Restart", "restart-race": "Restart race", recover: "Recover car", leave: "Leave race", friends: "Online Room", settings: "Settings", home: "Main menu", "hunt-again": "Start again", "hunt-leave": "Leave the hunt",
};

/** What is needed in the middle of a drive, one press away. */
export function PauseMenu() {
  const state = useRaceStore(), { race } = state, view = viewOf(state), inRace = view === "racing" || view === "waiting", hunted = useHuntStore(({ view }) => view !== "off"), night = useHuntStore(({ night }) => night);
  const car = carOf(useGarageStore(({ build }) => build)), score = useGameStore(state => Math.floor(state.score));
  const buttons = pauseButtons({ view, solo: !!race && isSolo(race), hunted }), leads = buttons.slice(0, buttons[0] === "join" ? 2 : 1), rest = buttons.slice(leads.length);
  const used = useMenu(({ used }) => used), first = buttons.find(button => button === used) ?? buttons[0];
  const press = (button: PauseButton) => () => {
    led(button);
    RUN[button]();
  };
  return <MenuScreen split title="Paused" onBack={resume} back="Resume" recover={recover}
    about={hunted ? `Yellow Car Horror · Night ${night}` : inRace ? `${EVENTS[race!.kind]}, ${RACE_ROUTES[race!.route].label}` : <>Free drive, {car.maker} {car.name}{(car.drifts || score > 0) && <>. <b className={styles.score}>{score.toLocaleString("en-US")}</b> points</>}</>}>
    <div className={styles.pause}>
      {leads.map((button, i) => <button key={button} type="button" data-item data-first={button === first || undefined} className={`${menu.button} ${styles.lead} ${i ? "" : menu.primary}`} onClick={press(button)}>
        {button === "resume" ? (inRace ? "Resume race" : "Resume driving") : NAMES[button]}<ChevronRight size={28} aria-hidden="true" />
      </button>)}
      <div className={`${layout.panel} ${styles.grid} ${rest.length === 4 ? styles.four : ""}`}>
        {rest.map(button => <button key={button} type="button" data-item data-first={button === first || undefined} className={`${menu.button} ${button === "car" ? styles.car : ""}`} onClick={press(button)}>{NAMES[button as keyof typeof NAMES]}{button === "car" && <> <small>{car.name}</small></>}</button>)}
      </div>
    </div>
  </MenuScreen>;
}
