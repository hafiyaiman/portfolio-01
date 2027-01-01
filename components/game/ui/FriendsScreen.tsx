"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronRight } from "lucide-react";
import { createRoom, joinRoom, leaveRoom, setName } from "../multiplayer/connection";
import { showCode } from "../multiplayer/protocol";
import { teleportTo, whereabouts } from "../multiplayer/teleport";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";
import { racing, useRaceStore, viewOf } from "../race/useRaceStore";
import { friendsRows, roomMessage, roomNews, type Places } from "./friendsRows";
import { LeaveSign } from "./LeaveSign";
import { MenuScreen, resume } from "./MenuScreen";
import { openScreen, useMenu } from "./menuStore";
import { useChaseStore } from "../chase/useChaseStore";
import { RowList } from "./RowList";
import { continueDriving, hostOnline, joinOnline, playSolo, useStage } from "./stage";
import menu from "./menu.module.css";
import layout from "./MenuLayout.module.css";
import styles from "./Screens.module.css";

/** A second click may not land on the row that took the place of the first. */
const DOUBLE_CLICK_MS = 500;

function JoinForm({ join }: { join: (text: string) => boolean }) {
  const field = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (join(field.current!.value)) return;
    setProblem(true);
    field.current!.focus();
  };
  return <form onSubmit={submit} noValidate>
    <label className={menu.label} htmlFor="invite">Room code</label>
    <div className={styles.join}>
      <input ref={field} id="invite" data-item className={menu.field} autoComplete="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="go"
        placeholder="K7M 2XP" aria-invalid={problem} aria-describedby="invite-problem" onChange={() => setProblem(false)} />
      <button type="submit" data-item className={menu.button}>Join room</button>
    </div>
    <p id="invite-problem" role="alert" className={menu.problem}>{problem && "A room code has 6 letters and numbers. Check it with your friend."}</p>
  </form>;
}

/** The room, its code and the friends in it. */
export function FriendsScreen({ onBack }: { onBack: () => void }) {
  const list = useRef<HTMLElement>(null);
  const room = useRoomStore(), { players } = room, race = useRaceStore(), view = viewOf(race), inRace = view === "racing" || view === "waiting";
  const onRoad = useStage(state => state.stage === "drive");
  const [copied, setCopied] = useState(false), [places, setPlaces] = useState<Places>({}), [notice, setNotice] = useState(""), [leaving, setLeaving] = useState(false);
  const statusChangedAt = useRef(-Infinity);
  /** Drive off as soon as the room answers. After typing a code only if somebody is there, since a wrong one opens an empty room. */
  const driveOnceJoined = useRef<"no" | "yes" | "if met">(useStage.getState().joining ? "if met" : "no");
  useEffect(() => useStage.setState({ joining: false }), []);

  useEffect(() => useRoomStore.subscribe((now, before) => {
    if (now.status === before.status) return;
    statusChangedAt.current = performance.now();
    if (!inRoom(now.status)) {
      setCopied(false);
      // It may name the code of the room that was left.
      setNotice("");
    }
    if (now.status !== "joined" || driveOnceJoined.current === "no") return;
    const alone = driveOnceJoined.current === "if met" && !now.players.length;
    driveOnceJoined.current = "no";
    if (alone) return;
    // Someone typing a name would drive with the rest of it.
    if (!(document.activeElement instanceof HTMLInputElement)) driveOn();
  }), []);

  useEffect(() => {
    if (!players.length) return;
    const look = () => {
      const now: Places = Object.fromEntries(players.map(({ slot }) => [slot, whereabouts(slot)]));
      setPlaces(before => (JSON.stringify(now) === JSON.stringify(before) ? before : now));
    };
    const first = setTimeout(look), every = setInterval(look, 500);
    return () => { clearTimeout(first); clearInterval(every); };
  }, [players]);

  const once = (run: () => void) => () => { if (performance.now() - statusChangedAt.current > DOUBLE_CLICK_MS) run(); };
  const quit = () => { driveOnceJoined.current = "no"; leaveRoom(); };
  const enter = () => { if (room.code) joinRoom(room.code); };
  const join = (text: string) => {
    if (!joinOnline(text)) return false;
    // From Home another screen like this one takes over on the road.
    if (onRoad) {
      driveOnceJoined.current = "if met";
      useStage.setState({ joining: false });
    }
    return true;
  };
  const rows = friendsRows(room, copied, {
    create: once(() => { driveOnceJoined.current = "no"; (onRoad ? createRoom : hostOnline)(); }),
    join: once(() => { driveOnceJoined.current = "yes"; enter(); }),
    retry: once(enter),
    cancel: once(quit),
    leave: once(inRace ? () => setLeaving(true) : quit),
    driveAlone: once(() => { quit(); driveOn(); }),
    teleport: slot => once(() => { if (teleportTo(slot)) resume(); else setNotice("Your friend cannot be reached right now."); })(),
    reload: () => window.location.reload(),
    edit: id => list.current?.querySelector<HTMLElement>(`[data-row="${id}"] input`)?.focus(),
    rename: setName,
    copy: async () => {
      const code = showCode(room.code!);
      try {
        // Missing on pages without https.
        await navigator.clipboard.writeText(code);
        setNotice("Code copied. Send it to your friends.");
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch {
        setNotice(`Copying did not work. Give your friends this code: ${code}.`);
      }
    },
  }, places, racing(race), onRoad);
  // Hosted from Kelam Kabut: the race waits one screen back.
  const pursuit = useChaseStore(state => state.view);
  const racingNext = useMenu(({ stack }) => stack.includes("pack")) && room.status === "joined";
  if (leaving) return <LeaveSign then={quit} onBack={() => setLeaving(false)} />;
  return <MenuScreen split title="Online Room" about={racingNext ? "Share the code. Start the race once your friends are here." : roomMessage(room)} onBack={onBack}>
    <div className={styles.roomPanels}>
      <section ref={list} className={layout.panel} aria-labelledby="room-actions">
        <h2 id="room-actions">{room.status === "solo" ? "Host a room" : "Room details"}</h2>
        <RowList rows={rows} label="Room" notice={notice} turned={() => setNotice("")} />
        {room.status === "joined" && room.chases && <button type="button" data-item className={menu.button} onClick={() => openScreen("chase")}>{pursuit?.phase === "lobby" ? "Join Police Chase" : "Police Chase"} <ChevronRight size={18} aria-hidden="true" /></button>}
        {racingNext && <button type="button" data-item className={`${menu.button} ${menu.primary}`} onClick={onBack}>Go to Kelam Kabut <ChevronRight size={18} aria-hidden="true" /></button>}
      </section>
      {room.status === "solo" && <section className={layout.panel} aria-labelledby="room-join">
        <h2 id="room-join">Join by code</h2>
        <JoinForm join={join} />
      </section>}
    </div>
    <p className="sr-only" role="status">{roomNews(room)}</p>
  </MenuScreen>;
}

/** Out of the menu, to the run there is. */
function driveOn() {
  const { stage, waiting } = useStage.getState();
  if (stage === "drive") resume();
  else if (waiting) continueDriving();
  else playSolo();
}
