"use client";

import { ChevronRight, Flag, Ghost, Siren, Users } from "lucide-react";
import { openRace } from "../race/raceChoice";
import { MenuScreen } from "./MenuScreen";
import { openScreen } from "./menuStore";
import menu from "./menu.module.css";
import styles from "./FunPlayScreen.module.css";

export function FunPlayScreen({ onBack }: { onBack: () => void }) {
  return <MenuScreen split title="Fun Play" onBack={onBack}>
    <div className={styles.modes}>
      <section className={`${styles.card} ${styles.tandem}`} aria-labelledby="tandem">
        <div className={styles.mode}>
          <Users size={20} aria-hidden="true" />
          <span>1 or 2 players</span>
        </div>
        <h2 id="tandem">Tandem drift</h2>
        <p>Two cars slide door to door on the roof circuit. Beat each driver to meet the next.</p>
        <button type="button" data-item data-first className={`${menu.button} ${menu.primary}`} onClick={() => openScreen("tandem")}>
          Choose a driver <ChevronRight size={18} aria-hidden="true" />
        </button>
      </section>
      <section className={`${styles.card} ${styles.horror}`} aria-labelledby="yellow-car">
        <div className={styles.mode}>
          <Ghost size={20} aria-hidden="true" />
          <span>1 player</span>
        </div>
        <h2 id="yellow-car">Yellow Car Horror</h2>
        <p>Three nights on the Genting climb. Reach the resort before the Yellow Car catches you.</p>
        <button type="button" data-item className={`${menu.button} ${menu.primary}`} onClick={() => openScreen("hunt")}>
          Choose a night <ChevronRight size={18} aria-hidden="true" />
        </button>
      </section>
      <section className={`${styles.card} ${styles.kart}`} aria-labelledby="kelam-kabut">
        <div className={styles.mode}>
          <Flag size={20} aria-hidden="true" />
          <span>1 to 8 players</span>
        </div>
        <h2 id="kelam-kabut">Kelam Kabut</h2>
        <p>A go-kart-style race round the resort loop. Pick up packs like Turbo, Payung and Durian.</p>
        <button type="button" data-item className={`${menu.button} ${menu.primary}`} onClick={() => openRace({ kind: "pack" })}>
          Choose a car <ChevronRight size={18} aria-hidden="true" />
        </button>
      </section>
      <section className={styles.card} aria-labelledby="police-chase">
        <div className={styles.mode}><Siren size={20} aria-hidden="true" /><span>1 to 8 players</span></div>
        <h2 id="police-chase">Police Chase</h2>
        <p>Evade the Polis with friends in your Online Room.</p>
        <button type="button" data-item className={`${menu.button} ${menu.primary}`} onClick={() => openScreen("chase")}>
          Choose a pursuit <ChevronRight size={18} aria-hidden="true" />
        </button>
      </section>
    </div>
  </MenuScreen>;
}
