"use client";

import { Camera, Car, ChevronRight, Flag, Gamepad2, Home, Play, RotateCcw, Settings, Users, Wrench } from "lucide-react";
import { useAwasStore } from "../awas/awasControl";
import { CHASE_NAMES } from "../chase/chaseMessages";
import { useChaseStore } from "../chase/useChaseStore";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { joinFromMenu } from "../race/answerInMenu";
import { openRace } from "../race/raceChoice";
import { leaveHunt, startHunt, useHuntStore } from "../hunt/huntControl";
import { leaveTandem, restartPair, useTandemStore } from "../tandem/tandemControl";
import { EVENTS } from "../race/raceText";
import { isSolo, useRaceStore, viewOf } from "../race/useRaceStore";
import { RACE_ROUTES } from "../multiplayer/raceRoutes";
import { useGameStore } from "../stores/useGameStore";
import { MenuScreen, resume } from "./MenuScreen";
import { led, openScreen, useMenu } from "./menuStore";
import { pauseButtons, pauseGroups, restartRace, type PauseButton } from "./pauseButtons";
import { goHome, openWorkshop } from "./stage";
import menu from "./menu.module.css";
import layout from "./MenuLayout.module.css";
import styles from "./Screens.module.css";

const recover = () => {
  useGameStore.getState().resetInPlace();
  resume();
};
const RUN: Record<PauseButton, () => void> = {
  resume, join: joinFromMenu, recover, race: () => openRace(), fun: () => openScreen("fun"), car: openWorkshop, home: goHome,
  restart: () => openScreen("restart"), leave: () => openScreen("leave"), friends: () => openScreen("friends"), settings: () => openScreen("settings"), saman: () => openScreen("saman"),
  "restart-race": () => { restartRace(); resume(); },
  "hunt-again": () => { startHunt(); resume(); }, "hunt-leave": () => { leaveHunt(); resume(); },
  "tandem-again": () => { restartPair(); resume(); }, "tandem-leave": () => { leaveTandem(); resume(); },
};
const NAMES: Record<Exclude<PauseButton, "resume">, string> = {
  saman: "Summons", join: "Join race", race: "Race", fun: "Fun Play", car: "Workshop", restart: "Restart", "restart-race": "Restart race", recover: "Recover car", leave: "Leave race", friends: "Online room", settings: "Settings", home: "Main menu", "hunt-again": "Start again", "hunt-leave": "Leave the hunt", "tandem-again": "Start again", "tandem-leave": "Leave the tandem",
};
const ICONS: Record<Exclude<PauseButton, "resume">, typeof Flag> = {
  saman: Camera, join: Flag, race: Flag, fun: Gamepad2, car: Car, restart: RotateCcw, "restart-race": RotateCcw, recover: Wrench, leave: Home, friends: Users, settings: Settings, home: Home, "hunt-again": RotateCcw, "hunt-leave": Home, "tandem-again": RotateCcw, "tandem-leave": Home,
};

/** What is needed in the middle of a drive, one press away. */
export function PauseMenu() {
  const state = useRaceStore(), { race } = state, view = viewOf(state), inRace = view === "racing" || view === "waiting", hunted = useHuntStore(({ view }) => view !== "off"), night = useHuntStore(({ night }) => night);
  const car = carOf(useGarageStore(({ build }) => build)), score = useGameStore(state => Math.floor(state.score));
  const partner = useTandemStore(({ view, partner }) => (view === "off" || view === "asking" || view === "invited" ? null : partner));
  const buttons = pauseButtons({ view, solo: !!race && isSolo(race), hunted, tandem: partner?.kind, saman: useAwasStore(({ saman }) => saman !== null) }), leads = buttons.slice(0, buttons[0] === "join" ? 2 : 1), rest = buttons.slice(leads.length);
  const groups = pauseGroups(rest, inRace ? "Race options" : hunted ? "Hunt options" : "Tandem options");
  const used = useMenu(({ used }) => used), first = buttons.find(button => button === used) ?? buttons[0];
  const slot = useRoomStore(state => state.slot);
  const pursuit = useChaseStore(({ view, dismissed }) => view && view.id !== dismissed && view.drivers.some(driver => driver.slot === slot && driver.outcome !== "left") ? view : null);
  if (pursuit && pursuit.phase !== "lobby") return <MenuScreen title={CHASE_NAMES[pursuit.mode]} about={pursuit.phase === "finished" ? "Match finished" : "The pursuit continues while this menu is open."} onBack={resume} back="Resume">
    <div className={styles.grid}>
      <button type="button" data-item data-first className={`${menu.button} ${menu.primary}`} onClick={resume}>Resume</button>
      <button type="button" data-item className={menu.button} onClick={() => openScreen("chase")}>{pursuit.phase === "finished" ? "Match results" : "Pursuit room"}</button>
      {pursuit.phase === "running" && <button type="button" data-item className={menu.button} onClick={recover}>Recover car</button>}
      <button type="button" data-item className={menu.button} onClick={() => {
        if (pursuit.phase === "finished") useChaseStore.setState({ dismissed: pursuit.id });
        goHome();
        openScreen("friends");
      }}>Back to Online Room</button>
    </div>
  </MenuScreen>;
  const press = (button: PauseButton) => () => {
    led(button);
    RUN[button]();
  };
  return <MenuScreen split title="Paused" onBack={resume} back="Resume" recover={recover}
    about={partner ? `Tandem drift with ${partner.name}` : hunted ? `Yellow Car Horror · Night ${night}` : inRace ? `${EVENTS[race!.kind]}, ${RACE_ROUTES[race!.route].label}` : <>Free drive, {car.maker} {car.name}{(car.drifts || score > 0) && <>. <b className={styles.score}>{score.toLocaleString("en-US")}</b> points</>}</>}>
    <div className={styles.pause}>
      <div className={styles.leads}>
        {leads.map((button, i) => <button key={button} type="button" data-item data-first={button === first || undefined} className={`${menu.button} ${styles.lead} ${i ? "" : menu.primary}`} onClick={press(button)}>
          <span className={styles.leadLabel}>
            {button === "resume" ? <Play size={22} fill="currentColor" aria-hidden="true" /> : <Flag size={22} aria-hidden="true" />}
            <span>{button === "resume" ? (inRace ? "Resume race" : "Resume driving") : NAMES[button]}</span>
          </span>
          <ChevronRight size={24} className={styles.leadArrow} aria-hidden="true" />
        </button>)}
      </div>
      <div className={`${layout.panel} ${styles.pausePanel}`}>
        {groups.map(({ title, buttons }) => <section key={title ?? "last"} className={styles.group} aria-label={title ?? "Game"}>
          {title && <h2>{title}</h2>}
          <div className={`${styles.grid} ${groups.length > 1 && title ? styles.three : ""}`}>
            {buttons.map(button => {
              const Icon = ICONS[button as keyof typeof ICONS];
              return <button key={button} type="button" data-item data-first={button === first || undefined} className={`${menu.button} ${styles.tile}`} onClick={press(button)}>
                <span className={styles.tileLabel}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{NAMES[button as keyof typeof NAMES]}</span>
                </span>
              </button>;
            })}
          </div>
        </section>)}
      </div>
    </div>
  </MenuScreen>;
}
