"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { MAX_NAME } from "../multiplayer/protocol";
import { setName } from "../multiplayer/connection";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { getActiveGamepad } from "../physics/useGamepad";
import { HomeScreenTip } from "./HomeScreenTip";
import { MapCredits } from "./MapCredits";
import { hostOnline, joinOnline, playSolo } from "./stage";
import styles from "./StartScreen.module.css";

function Choice({ title, text, lead, run }: { title: string; text: string; lead?: boolean; run: () => void }) {
  return <button type="button" data-start className={`${styles.choice} ${lead ? styles.lead : ""}`} onClick={run}>
    <span><strong>{title}</strong><small>{text}</small></span>
    <ChevronRight size={22} aria-hidden="true" />
  </button>;
}

function NameField() {
  const name = useRoomStore(state => state.name);
  const [text, setText] = useState<string | null>(null);
  return <label className={styles.label}>Your name
    <input data-start className={styles.field} value={text ?? name} maxLength={MAX_NAME} autoComplete="off" spellCheck={false} enterKeyHint="done"
      onChange={event => setText(event.target.value)}
      // An empty name keeps the old one.
      onBlur={() => { if (text !== null) setName(text); setText(null); }}
      onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
  </label>;
}

function JoinForm() {
  const field = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState(false);
  const join = (event: FormEvent) => {
    event.preventDefault();
    if (joinOnline(field.current!.value)) return;
    setProblem(true);
    field.current!.focus();
  };
  return <form onSubmit={join} noValidate>
    <label className={styles.label} htmlFor="invite">Invite link from a friend</label>
    <div className={styles.join}>
      <input ref={field} id="invite" data-start className={styles.field} autoComplete="off" autoCapitalize="off" spellCheck={false} inputMode="url" enterKeyHint="go"
        placeholder="Paste the link" aria-invalid={problem} aria-describedby="invite-problem" onChange={() => setProblem(false)} />
      <button type="submit" data-start className={styles.submit}>Join</button>
    </div>
    <p id="invite-problem" role="alert" className={styles.problem}>{problem && "This is not a complete invite link. Ask your friend to copy it again."}</p>
  </form>;
}

/** The first screen of the game. The mountain is only built after a choice. */
export function StartScreen() {
  const root = useRef<HTMLDivElement>(null);
  const [online, setOnline] = useState(false);

  useEffect(() => {
    root.current?.querySelector<HTMLElement>("button[data-start]")?.focus({ preventScroll: true });
  }, [online]);

  const move = (by: number) => {
    const all = [...root.current!.querySelectorAll<HTMLElement>("[data-start]")], at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + by + all.length) % all.length]?.focus();
  };
  const keys = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Escape") setOnline(false);
  };

  useEffect(() => {
    let request = requestAnimationFrame(poll), held = true;
    function poll() {
      request = requestAnimationFrame(poll);
      const pad = getActiveGamepad();
      if (!pad) return;
      const on = (button: number) => !!pad.buttons[button]?.pressed;
      const down = on(13) || pad.axes[1] > 0.5, up = on(12) || pad.axes[1] < -0.5;
      const any = down || up || on(0) || on(1);
      // One step per press. A button still held from another screen does nothing.
      if (any && !held) {
        if (down || up) move(down ? 1 : -1);
        else if (on(1)) setOnline(false);
        else if (document.activeElement instanceof HTMLButtonElement) document.activeElement.click();
      }
      held = any;
    }
    return () => cancelAnimationFrame(request);
  }, []);

  return <div ref={root} className={styles.screen} onKeyDown={keys}>
    <Image src="/img/game/start.webp" alt="" fill priority sizes="100vw" className={styles.picture} />
    <div className={styles.shade} />
    <div className={styles.content}>
      <header>
        <h1 className={styles.title}>Genting Drift</h1>
        <p className={styles.place}>{online ? "Drive the same mountain with up to seven friends." : "Drift from Genting Sempah up to the resort."}</p>
      </header>
      <section className={styles.menu} aria-label={online ? "Play online" : "Start"}>
        {online ? <>
          <NameField />
          <Choice lead title="Create a room" text="You get a link to send to your friends." run={hostOnline} />
          <JoinForm />
          <button type="button" data-start className={styles.back} onClick={() => setOnline(false)}>Back</button>
        </> : <>
          <Choice lead title="Play solo" text="Just you and the mountain." run={playSolo} />
          <Choice title="Play online" text="Create a room or join a friend." run={() => setOnline(true)} />
          <HomeScreenTip className={styles.tip} />
        </>}
      </section>
      <footer className={styles.footer}>
        <Link href="/">Exit to portfolio</Link>
        <a href="/models/CREDITS.md" target="_blank" rel="noreferrer">Credits</a>
        <MapCredits className={styles.credits} />
      </footer>
    </div>
  </div>;
}
