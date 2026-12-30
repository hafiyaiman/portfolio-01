"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Color, SRGBColorSpace } from "three";
import menu from "../ui/menu.module.css";
import styles from "./Garage.module.css";

/** Hue in degrees, the others in percent. Kept beside the paint, because a grey one has no hue to come back to. */
export type Mix = { hue: number; strength: number; brightness: number };

export function mixOf(paint: string): Mix {
  const { h, s, l } = new Color(paint).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  return { hue: Math.round(h * 360) % 360, strength: Math.round(s * 100), brightness: Math.round(l * 100) };
}
export const paintOf = ({ hue, strength, brightness }: Mix) => `#${new Color().setHSL(hue / 360, strength / 100, brightness / 100, SRGBColorSpace).getHexString()}`;

const SLIDERS = [
  { id: "hue", label: "Colour", max: 359, turn: 10, unit: " degrees", stops: [0, 60, 120, 180, 240, 300, 359] },
  { id: "strength", label: "Strength", max: 100, turn: 5, unit: "%", stops: [0, 100] },
  { id: "brightness", label: "Brightness", max: 100, turn: 5, unit: "%", stops: [0, 50, 100] },
] as const;

/** Three sliders for a paint of one's own. The arrows beside them are what a controller turns. */
export function PaintMixer({ mix, change }: { mix: Mix; change: (mix: Mix) => void }) {
  const root = useRef<HTMLDivElement>(null);
  // It opens below the paints, where a small screen would not show it.
  useEffect(() => { root.current?.scrollIntoView({ block: "nearest" }); }, []);
  return <div ref={root} className={styles.mixer} role="group" aria-label="Mix your own colour">
    {SLIDERS.map(({ id, label, max, turn, unit, stops }) => {
      const set = (value: number) => change({ ...mix, [id]: value });
      // The hue goes round; the others end.
      const by = (step: number) => set(id === "hue" ? (mix.hue + step + 360) % 360 : Math.min(max, Math.max(0, mix[id] + step)));
      const track = stops.map(stop => paintOf(id === "hue" ? { hue: stop, strength: 100, brightness: 50 } : { ...mix, [id]: stop })).join(", ");
      return <div key={id} className={styles.slider} data-stepper>
        <label htmlFor={`paint-${id}`}>{label}</label>
        <button type="button" data-turn="-1" className={`${menu.button} ${menu.icon}`} aria-label={`Less: ${label}`} onClick={() => by(-turn)}><ChevronLeft size={22} aria-hidden="true" /></button>
        <input id={`paint-${id}`} data-item type="range" min={0} max={max} value={mix[id]} aria-valuetext={`${mix[id]}${unit}`}
          style={{ "--track": `linear-gradient(90deg, ${track})` } as CSSProperties} onChange={event => set(Number(event.target.value))} />
        <button type="button" data-turn="1" className={`${menu.button} ${menu.icon}`} aria-label={`More: ${label}`} onClick={() => by(turn)}><ChevronRight size={22} aria-hidden="true" /></button>
      </div>;
    })}
  </div>;
}
