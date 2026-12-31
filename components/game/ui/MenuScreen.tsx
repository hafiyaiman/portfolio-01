"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { RaceInvitation } from "../race/RaceInvitation";
import type { Road } from "../multiplayer/raceMessages";
import { useGameStore } from "../stores/useGameStore";
import type { Section } from "./Board";
import { inputHints } from "./inputHints";
import { MenuBoard } from "./MenuBoard";
import { MenuStatus } from "./MenuStatus";
import { closeScreens } from "./menuStore";
import { useStage } from "./stage";
import { followPointer, useMenuKeys } from "./useMenuKeys";
import { usePad } from "./usePad";
import { useTouch } from "./useTouch";
import menu from "./menu.module.css";
import layout from "./MenuLayout.module.css";
import styles from "./Screens.module.css";

/** Closes every menu and drives on. */
export function resume() {
  closeScreens();
  useGameStore.getState().setPaused(false);
}

type Props = {
  title: string; about?: ReactNode; context?: string; raceRoad?: Road;
  /** What Back does, and what the button for it is called. */
  onBack: () => void; back?: string;
  sections?: { label: string; list: readonly Section[]; at: string; go: (id: string) => void };
  recover?: () => void;
  size?: "question";
  split?: boolean;
  /** What Back does, in the line of keys. */
  backHint?: string;
  children: ReactNode;
};

/** A menu on its sign, over the poster of Home or over the stopped road. */
export function MenuScreen({ title, about, context, raceRoad, onBack, back = "Back", sections, recover, size, split = false, backHint = back, children }: Props) {
  const root = useRef<HTMLDivElement>(null), road = useStage(state => state.stage === "drive");
  const { keys } = inputHints(usePad().connected, useTouch());
  useMenuKeys(root, onBack, {
    recover, ...(road && { start: resume }),
    ...(sections && { page: (by: 1 | -1) => {
      const { list, at, go } = sections;
      go(list[(list.findIndex(({ id }) => id === at) + by + list.length) % list.length].id);
    } }),
  });
  useEffect(() => {
    const first = root.current?.querySelector<HTMLElement>("[data-first]");
    (first ?? root.current)?.focus({ preventScroll: true });
    // The button that led away may be further down a low screen.
    first?.scrollIntoView({ block: "nearest" });
  }, []);
  return <div ref={root} className={`${layout.overlay} ${road ? layout.over : ""}`} role="dialog" aria-modal="true" aria-labelledby="menu-title" tabIndex={-1} onMouseMove={followPointer}>
    <RaceInvitation />
    <MenuStatus compact raceRoad={raceRoad} />
    <MenuBoard className={size === "question" ? layout.question : ""} title={title} titleId="menu-title" about={about} context={context} onBack={onBack} back={back} sections={sections}
      foot={keys && <>
        <span className={styles.keys}><kbd>{keys.select}</kbd> Select</span>
        <span className={styles.keys}><kbd>{keys.confirm}</kbd> Confirm</span>
        {sections && <span className={styles.keys}><kbd>{keys.sections}</kbd> Page</span>}
        <span className={styles.keys}><kbd>{keys.back}</kbd> {backHint}</span>
      </>}>
      <div className={`${menu.scroll} ${styles.main}`}>{split ? children : <div className={layout.panel}>{children}</div>}</div>
    </MenuBoard>
  </div>;
}
