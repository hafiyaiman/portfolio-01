import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useRef, type CSSProperties } from "react";
import type { Group } from "three";
import { EMOTES } from "../multiplayer/emotes";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { packNow, slotTopped } from "../packs/packControl";
import { carBody } from "../physics/carBody";
import { EmoteBurst, EmoteIcon } from "./EmoteIcon";
import styles from "./RoomEmotes.module.css";

export function CarEmote({ slot }: { slot: number }) {
  const emote = useRoomStore(room => room.carEmotes[slot]);
  if (!emote) return null;
  const { color, label } = EMOTES[emote.id];
  return <div key={emote.sequence} className={styles.sticker} data-car-emote aria-hidden="true"
    style={{ "--emote-color": color } as CSSProperties}>
    <b className={styles.callout}>{label}</b>
    <span className={styles.character}>
      <EmoteBurst id={emote.id} />
      <EmoteIcon id={emote.id} />
    </span>
  </div>;
}

export function LocalCarEmote() {
  const slot = useRoomStore(room => room.slot !== null && room.carEmotes[room.slot] ? room.slot : null);
  return slot === null ? null : <LocalEmoteAnchor slot={slot} />;
}

function LocalEmoteAnchor({ slot }: { slot: number }) {
  const place = useRef<Group>(null);
  const anchor = useRef<HTMLDivElement>(null);
  useFrame(() => {
    const body = carBody.current;
    if (anchor.current) anchor.current.style.display = body ? "" : "none";
    if (body && place.current) {
      const { x, y, z } = body.translation();
      // Above an open umbrella, as the names of others are.
      place.current.position.set(x, y + (slotTopped(slot, packNow()) ? 2.35 : 1.45), z);
    }
  }, -2.3);
  return <group ref={place}>
    <Html center zIndexRange={[5, 0]} pointerEvents="none">
      <div ref={anchor} className={styles.ownAnchor} style={{ display: "none" }}><CarEmote slot={slot} /></div>
    </Html>
  </group>;
}
