"use client";

import { Lock } from "lucide-react";
import { useGarageStore } from "../garage/useGarageStore";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";
import { CarField } from "../ui/CarField";
import { MenuScreen } from "../ui/MenuScreen";
import { openScreen } from "../ui/menuStore";
import { driveToHunt } from "../ui/stage";
import { Switch } from "../ui/Switch";
import menu from "../ui/menu.module.css";
import layout from "../ui/MenuLayout.module.css";
import { setGentle, useHuntStore } from "./huntControl";
import { furthest, isOpen, nightState } from "./huntSaves";
import { NIGHT_IDS, type Night } from "./nights";
import styles from "./HuntScreen.module.css";

const WORDS: Record<Night, { name: string; line: string }> = {
  1: { name: "The first night", line: "It is out there." },
  2: { name: "The second night", line: "It hunts you." },
  3: { name: "The last night", line: "It does not leave. A faster car helps." },
};
const SCARES = [{ id: "full", label: "Full scares" }, { id: "gentle", label: "Gentle scares" }] as const;

/** Chooses the night, the scares and the car. */
export function HuntScreen({ onBack }: { onBack: () => void }) {
  const saves = useHuntStore(state => state.saves), car = useGarageStore(state => state.build.car), lead = furthest(saves);
  const room = useRoomStore(({ status }) => inRoom(status));
  const start = (night: Night) => {
    // A room may have come back while this screen was open.
    if (isOpen(saves, night) && !driveToHunt(night) && inRoom(useRoomStore.getState().status)) openScreen("friends");
  };
  return <MenuScreen split title="Yellow Car Horror" context="Fun Play" about={room ? "Leave your online room to start a night." : "Reach the resort before it reaches you."} onBack={onBack}>
    <div className={styles.hunt}>
      <section className={`${layout.panel} ${styles.nights}`} aria-labelledby="hunt-nights">
        <h2 id="hunt-nights">Choose a night</h2>
        {NIGHT_IDS.map(night => {
          const open = isOpen(saves, night), { name, line } = WORDS[night];
          return <button key={night} type="button" data-item data-first={!room && night === lead || undefined} aria-disabled={room || !open || undefined}
            className={`${menu.button} ${styles.night} ${room || !open ? styles.locked : night === lead ? `${menu.primary} ${styles.lead}` : ""}`} onClick={() => { if (!room) start(night); }}>
            <span className={styles.words}><strong>{name}</strong> <small>{line}</small></span>{" "}
            <span className={styles.state}>{!open && <Lock size={16} aria-hidden="true" />}{nightState(saves, night, car)}</span>
          </button>;
        })}
      </section>
      <section className={`${layout.panel} ${styles.scares}`} aria-labelledby="hunt-options">
        <h2 id="hunt-options">Scares and car</h2>
        <Switch label="Scares" options={SCARES} at={saves.gentle ? "gentle" : "full"} choose={id => setGentle(id === "gentle")} />
        <p className={menu.note}>Gentle: no blackouts, knocks or shrieks, and nothing jumps out at you.</p>
        <CarField className={styles.car} />
      </section>
      {room && <button type="button" data-item data-first className={`${menu.button} ${menu.primary} ${styles.room}`} onClick={() => openScreen("friends")}>Open Online Room</button>}
    </div>
  </MenuScreen>;
}
