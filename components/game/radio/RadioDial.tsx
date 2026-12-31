"use client";

import { useEffect, useRef, type CSSProperties, type FocusEvent, type PointerEvent } from "react";
import { Ban, Radio } from "lucide-react";
import { useAudioStore } from "../audio/useAudioStore";
import { useCrash } from "../physics/crashJokes";
import { useRaceStore, viewOf } from "../race/useRaceStore";
import { STATIONS, stationOf, type StationId } from "./stations";
import { closeDial, holdDial, openDial, radioLine, touchStation, useRadioStore } from "./useRadioStore";
import styles from "./RadioDial.module.css";

const PLACES: { id: StationId | null; name: string; short?: string; dark?: true }[] = [{ id: null, name: "Radio off" }, ...STATIONS];
/** Off is at the bottom. */
const turn = (place: number) => `${0.5 + place / PLACES.length}turn`;

/** What a race asks or tells, and the joke after a crash, stand in the place of the dial. */
function useTaken() {
  const race = useRaceStore(state => { const view = viewOf(state); return view === "asking" || view === "result"; });
  return useCrash(state => state.joke !== null) || race;
}

/** A second finger makes no click while the first holds a pad, and a single one makes both. */
function usePress() {
  const lifted = useRef(-Infinity), from = useRef(0);
  return (run: () => void) => ({
    // A button that keeps the focus would take the next press of Space, which is the handbrake.
    onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
    onPointerDown: (event: PointerEvent) => { from.current = event.clientX; },
    onPointerUp: (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      lifted.current = event.timeStamp;
      // A finger that moved was swiping the row.
      if (Math.abs(event.clientX - from.current) < 12) run();
    },
    onClick: (event: { timeStamp: number }) => { if (event.timeStamp - lifted.current > 700) run(); },
  });
}

export function RadioButton({ className, style }: { className: string; style?: CSSProperties }) {
  const taken = useTaken(), dial = useRadioStore(state => state.dial) && !taken, station = useRadioStore(state => stationOf(state.station)), press = usePress();
  return <button type="button" className={className} style={style} data-radio-button data-on={station ? "" : undefined} disabled={taken} aria-expanded={dial} title="Radio (Q, E)"
    aria-label={`Radio, ${station?.name ?? "off"}`} {...press(dial ? closeDial : openDial)}><Radio size={20} aria-hidden="true" /></button>;
}

/** The stations over the road for a moment while turning: in a ring, or on a small screen in a row to swipe. */
export function RadioDial() {
  const taken = useTaken(), { dial: open, station: chosen, signal, volume } = useRadioStore(), dial = open && !taken;
  const { muted, volume: gameVolume } = useAudioStore(), station = stationOf(chosen), press = usePress();
  const line = station ? radioLine({ signal, volume }, { muted, volume: gameVolume }) : "", trouble = signal === "lost" || signal === "blocked";
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { if (taken) closeDial(); }, [taken]);
  // The chosen one in the middle of the row. The ring has nothing to scroll.
  useEffect(() => {
    const picked = row.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (picked) row.current!.scrollLeft = picked.offsetLeft + picked.offsetWidth / 2 - row.current!.clientWidth / 2;
  }, [dial, chosen]);
  // Only the keyboard brings the focus here.
  const left = (event: FocusEvent) => { if (!event.currentTarget.contains(event.relatedTarget)) closeDial(); };
  return <>
    <p className="sr-only" role="status">{dial ? `Radio: ${station?.name ?? "off"}. ${station?.plays ?? ""}` : ""}{station && trouble ? ` ${line}` : ""}</p>
    {dial && <div className={styles.veil} />}
    {dial && <div className={styles.dial} role="group" aria-label="Radio stations" data-radio-dial style={{ "--count": PLACES.length } as CSSProperties} onFocus={holdDial} onBlur={left}>
      <div ref={row} className={styles.stations} onTouchMove={openDial}>
        {PLACES.map(({ id, name, short, dark }, at) => <button key={name} type="button" className={styles.place} aria-label={name} aria-pressed={id === chosen} data-dark={dark}
          style={{ "--turn": turn(at) } as CSSProperties} {...press(() => touchStation(id))}>
          {/* eslint-disable @next/next/no-img-element -- a few kilobytes each, already in their size */}
          {id ? <><img src={`/radio/${id}.webp`} alt={short} draggable={false} /><img src={`/radio/${id}-color.webp`} alt={short} draggable={false} /></> : <Ban aria-hidden="true" />}
          {/* eslint-enable @next/next/no-img-element */}
        </button>)}
      </div>
      <p className={styles.now} aria-hidden="true"><b>{station?.name ?? "Radio off"}</b>{station && <span data-signal={signal}>{line}</span>}</p>
    </div>}
  </>;
}
