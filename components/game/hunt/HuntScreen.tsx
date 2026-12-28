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
  const start = (night: Night) => {
    // A room may have come back while this screen was open.
    if (isOpen(saves, night) && !driveToHunt(night) && inRoom(useRoomStore.getState().status)) openScreen("friends");
  };
  return <MenuScreen size="wide" title="Yellow Car" about="Reach the resort before it reaches you." onBack={onBack}>
    <div className={styles.hunt}>
      <div className={styles.nights}>
        {NIGHT_IDS.map(night => {
          const open = isOpen(saves, night), { name, line } = WORDS[night];
          return <button key={night} type="button" data-item data-first={night === lead || undefined} aria-disabled={!open || undefined}
            className={`${menu.button} ${styles.night} ${night === lead ? `${menu.primary} ${styles.lead}` : open ? "" : styles.locked}`} onClick={() => start(night)}>
            <span className={styles.words}><strong>{name}</strong> <small>{line}</small></span>{" "}
            <span className={styles.state}>{!open && <Lock size={16} aria-hidden="true" />}{nightState(saves, night, car)}</span>
          </button>;
        })}
      </div>
      <div className={styles.scares}>
        <Switch label="Scares" options={SCARES} at={saves.gentle ? "gentle" : "full"} choose={id => setGentle(id === "gentle")} />
        <p className={menu.note}>Gentle: no blackouts, knocks or shrieks, and nothing jumps out at you.</p>
      </div>
      <CarField className={styles.car} />
    </div>
  </MenuScreen>;
}
