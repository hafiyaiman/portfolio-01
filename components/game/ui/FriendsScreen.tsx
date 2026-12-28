"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoom, inviteLink, joinRoom, leaveRoom, setName } from "../multiplayer/connection";
import { teleportTo, whereabouts } from "../multiplayer/teleport";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";
import { racing, useRaceStore, viewOf } from "../race/useRaceStore";
import { friendsRows, roomMessage, roomNews, type Copying, type Places } from "./friendsRows";
import { LeaveSign } from "./LeaveSign";
import { MenuScreen, resume } from "./MenuScreen";
import { RowList } from "./RowList";
import { continueDriving, hostOnline, joinOnline, playSolo, useStage } from "./stage";
import menu from "./menu.module.css";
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
  return <form className={styles.invite} onSubmit={submit} noValidate>
    <label className={menu.label} htmlFor="invite">Invite link from a friend</label>
    <div className={styles.join}>
      <input ref={field} id="invite" data-item className={menu.field} autoComplete="off" autoCapitalize="off" spellCheck={false} inputMode="url" enterKeyHint="go"
        placeholder="Paste the link" aria-invalid={problem} aria-describedby="invite-problem" onChange={() => setProblem(false)} />
      <button type="submit" data-item className={menu.button}>Join</button>
    </div>
    <p id="invite-problem" role="alert" className={menu.problem}>{problem && "This is not a complete invite link. Ask your friend to copy it again."}</p>
  </form>;
}

/** The room, its invite link and the friends in it. */
export function FriendsScreen({ onBack }: { onBack: () => void }) {
  const list = useRef<HTMLDivElement>(null);
  const room = useRoomStore(), { players } = room, race = useRaceStore(), view = viewOf(race), inRace = view === "racing" || view === "waiting";
  const onRoad = useStage(state => state.stage === "drive");
  const [copying, setCopying] = useState<Copying | null>(null), [places, setPlaces] = useState<Places>({}), [notice, setNotice] = useState(""), [leaving, setLeaving] = useState(false);
  const statusChangedAt = useRef(-Infinity);
  /** Drive off as soon as the room answers. */
  const driveOnceJoined = useRef(useStage.getState().joining);
  useEffect(() => useStage.setState({ joining: false }), []);

  useEffect(() => useRoomStore.subscribe((now, before) => {
    if (now.status === before.status) return;
    statusChangedAt.current = performance.now();
    if (!inRoom(now.status)) setCopying(null);
    if (now.status !== "joined" || !driveOnceJoined.current) return;
    driveOnceJoined.current = false;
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
  const quit = () => { driveOnceJoined.current = false; leaveRoom(); };
  const enter = () => { if (room.code) joinRoom(room.code); };
  const join = (text: string) => {
    if (!joinOnline(text)) return false;
    // From Home another screen like this one takes over on the road.
    if (onRoad) {
      driveOnceJoined.current = true;
      useStage.setState({ joining: false });
    }
    return true;
  };
  const rows = friendsRows(room, copying, {
    create: once(() => { driveOnceJoined.current = false; (onRoad ? createRoom : hostOnline)(); }),
    join: once(() => { driveOnceJoined.current = true; enter(); }),
    retry: once(enter),
    cancel: once(quit),
    leave: once(inRace ? () => setLeaving(true) : quit),
    driveAlone: once(() => { quit(); driveOn(); }),
    teleport: slot => once(() => { if (teleportTo(slot)) resume(); else setNotice("Your friend cannot be reached right now."); })(),
    reload: () => window.location.reload(),
    edit: id => list.current?.querySelector<HTMLElement>(`[data-row="${id}"] input`)?.focus(),
    rename: setName,
    copy: async () => {
      const link = inviteLink(room.code!);
      try {
        // Missing on pages without https.
        await navigator.clipboard.writeText(link);
        setNotice("Link copied. Send it to your friends.");
        setCopying({ link: null, copied: true });
        setTimeout(() => setCopying(now => (now?.copied ? null : now)), 2500);
      } catch {
        setCopying({ link, copied: false });
        setNotice("The browser did not allow copying. Select the link and copy it yourself.");
      }
    },
  }, places, racing(race), onRoad);
  if (leaving) return <LeaveSign then={quit} onBack={() => setLeaving(false)} />;
  return <MenuScreen title="Friends" about={roomMessage(room)} onBack={onBack}>
    <div ref={list} className={styles.main}>
      <RowList rows={rows} label="Room" notice={notice} turned={() => setNotice("")} />
      {room.status === "solo" && <JoinForm join={join} />}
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
