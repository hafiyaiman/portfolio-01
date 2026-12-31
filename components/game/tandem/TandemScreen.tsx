"use client";

import { Lock, Trophy } from "lucide-react";
import hunt from "../hunt/HuntScreen.module.css";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";
import { useStage } from "../ui/stageStore";
import { MenuScreen } from "../ui/MenuScreen";
import { openScreen } from "../ui/menuStore";
import { driveToTandem } from "../ui/stage";
import menu from "../ui/menu.module.css";
import layout from "../ui/MenuLayout.module.css";
import { LEVELS, LEVEL_NAMES, type Level } from "./levels";
import { useTandemStore } from "./tandemControl";
import { isOpen, nextUp } from "./tandemSaves";
import { inPoints, levelState } from "./tandemWords";

const LINES: Record<Level, string> = {
  beginner: "Small angles, and room at the door.",
  street: "Wider slides, and a car's door away.",
  pro: "Full angle, right at your door.",
};

/** Chooses who to drive with: a computer driver, or a friend in the room. */
export function TandemScreen({ onBack }: { onBack: () => void }) {
  const { saves, note } = useTandemStore(), room = useRoomStore(({ status }) => inRoom(status)), players = useRoomStore(state => state.players), driving = useStage(({ stage }) => stage === "drive");
  const lead = nextUp(saves);
  return <MenuScreen split title="Tandem drift" context="Fun Play" about={room ? "Leave your online room to meet the computer drivers." : "Slide door to door on the resort roof. One run you chase, one you lead."} onBack={onBack}>
    <div className={hunt.hunt}>
      <section className={`${layout.panel} ${hunt.nights}`} aria-labelledby="tandem-drivers">
        <h2 id="tandem-drivers">Choose a driver</h2>
        {LEVELS.map((level, i) => {
          const open = isOpen(saves, level);
          return <button key={level} type="button" data-item data-first={!room && level === lead || undefined} aria-disabled={room || !open || undefined}
            className={`${menu.button} ${hunt.night} ${room || !open ? hunt.locked : level === lead ? `${menu.primary} ${hunt.lead}` : ""}`} onClick={() => { if (!room && open) driveToTandem({ level }); }}>
            <span className={hunt.words}><strong>{LEVEL_NAMES[level]}</strong> <small>{LINES[level]}</small></span>{" "}
            <span className={hunt.state}>{!open ? <Lock size={16} aria-hidden="true" /> : saves.beaten.includes(level) && <Trophy size={16} aria-hidden="true" />}{levelState(saves, level, LEVELS[i - 1] ?? null)}</span>
          </button>;
        })}
      </section>
      <section className={`${layout.panel} ${hunt.scares}`} aria-labelledby="tandem-friends">
        <h2 id="tandem-friends">With a friend</h2>
        <p className={menu.note}>Two runs and one score for both of you.{saves.best.friend ? ` Your best together: ${inPoints(saves.best.friend)}.` : ""} You drive the S15.</p>
        {note && <p className={menu.note} role="status">{note}</p>}
        {room && driving ? players.length ? players.map(({ slot, name }, i) => <button key={slot} type="button" data-item data-first={i === 0 || undefined} className={menu.button} onClick={() => driveToTandem({ slot })}>Ask {name}</button>)
          : <p className={menu.note}>Nobody else is in your room yet.</p>
          : null}
        <button type="button" data-item data-first={room && !(driving && players.length) || undefined} className={menu.button} onClick={() => openScreen("friends")}>Open Online Room</button>
      </section>
    </div>
  </MenuScreen>;
}
