"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Minus, PanelBottom, PanelTop, Plus, Radio, SwitchCamera, Undo2 } from "lucide-react";
import { PackPicture } from "../packs/PackPicture";
import { useTouchLayout } from "../stores/useTouchLayout";
import { useTransmissionSettings } from "../stores/useTransmissionSettings";
import { padUnder, type Box } from "./padUnder";
import { OVERVIEW, overviewPath } from "./routeMap";
import { useStage } from "./stage";
import { CONTROL_NAMES, CONTROLS, covered, inside, OPACITY, placeOf, SIZE, turn, USUAL, type Control, type Layout, type Place, type TouchLayout } from "./touchLayout";
import { PadShapes, Shifts } from "./TouchPads";
import { useMenuKeys } from "./useMenuKeys";
import pack from "../packs/PackHud.module.css";
import hud from "./SimpleGameHUD.module.css";
import menu from "./menu.module.css";
import styles from "./TouchEditor.module.css";

/** How far a finger moves before it drags rather than taps, and how far one press of an arrow goes. In CSS pixels. */
const SLACK = 6, NUDGE = 8;
const WAYS = [["left", -1, 0, ArrowLeft], ["up", 0, -1, ArrowUp], ["down", 0, 1, ArrowDown], ["right", 1, 0, ArrowRight]] as const;
const NOTES: Partial<Record<Control, string>> = { horn: "Shown while you are in a room.", shiftDown: "Shown with manual transmission.", shiftUp: "Shown with manual transmission.", pack: "Shown in Kelam Kabut while you hold one." };
const isDisplay = ({ dataset }: HTMLElement) => dataset.control === "map" || dataset.control === "dial";
const percent = (value: number) => `${Math.round(value * 100)}%`;
/** How much of `b` lies under `a`. */
const hides = (a: Box, b: Box) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

function Turner({ label, value, range, onTurn }: { label: string; value: number; range: { min: number; max: number }; onTurn: (by: 1 | -1) => void }) {
  return <div className={styles.turner} role="group" aria-label={label}>
    <span>{label}</span>
    <button type="button" data-item aria-label={`${label}: less`} aria-disabled={value <= range.min} onClick={() => onTurn(-1)}><Minus size={18} aria-hidden="true" /></button>
    <output>{percent(value)}</output>
    <button type="button" data-item aria-label={`${label}: more`} aria-disabled={value >= range.max} onClick={() => onTurn(1)}><Plus size={18} aria-hidden="true" /></button>
  </div>;
}

/** The buttons, the map and the dial of the touch screen as they stand on the road, to drag about and to make larger or smaller. Every change is kept at once. */
export function TouchEditor({ onClose }: { onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null), field = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  const saved = useTouchLayout(), manual = useTransmissionSettings(state => state.manual), road = useStage(state => state.stage === "drive");
  const [chosen, setChosen] = useState<Control>("throttle"), [dragged, setDragged] = useState<Layout | null>(null);
  const [low, setLow] = useState(false), [over, setOver] = useState<string | null>(null), [before, setBefore] = useState<TouchLayout | null>(null);
  const finger = useRef<{ id: number; control: Control; x: number; y: number; from: Required<Layout>; to: Required<Layout> | null } | null>(null);
  useMenuKeys(root, onClose);
  useEffect(() => { root.current?.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true }); }, []);

  const shown: TouchLayout = { layout: dragged ?? saved.layout, opacity: saved.opacity };
  const button = (id: Control) => field.current!.querySelector<HTMLElement>(`[data-control=${id}]`)!;
  const screen = () => field.current!.getBoundingClientRect();
  /** Where everything stands now. The usual places are read from the screen, since only the style sheet knows them. */
  const current = (): Required<Layout> => {
    const frame = screen();
    return Object.fromEntries(CONTROLS.map(id => {
      const own = saved.layout?.[id];
      if (own) return [id, own];
      const { left, top, width, height } = button(id).getBoundingClientRect();
      return [id, { x: (left + width / 2 - frame.left) / frame.width, y: (top + height / 2 - frame.top) / frame.height, size: 1 }];
    })) as Required<Layout>;
  };
  const put = (layout: Required<Layout>, id: Control, place: Place): Required<Layout> => {
    const { offsetWidth: width, offsetHeight: height } = button(id);
    return { ...layout, [id]: inside(place, { width, height }, screen()) };
  };
  const keep = (layout: Required<Layout>, id: Control) => {
    const frame = screen(), boxes: Partial<Record<Control | "pause", Box>> = { pause: field.current!.querySelector("[data-fixed]")!.getBoundingClientRect() };
    for (const other of CONTROLS) {
      if (!manual && (other === "shiftDown" || other === "shiftUp")) continue;
      const { x, y, size } = layout[other], { offsetWidth, offsetHeight } = button(other);
      const middle = { x: frame.left + x * frame.width, y: frame.top + y * frame.height }, half = { x: offsetWidth * size / 2, y: offsetHeight * size / 2 };
      boxes[other] = { left: middle.x - half.x, right: middle.x + half.x, top: middle.y - half.y, bottom: middle.y + half.y };
    }
    const other = covered<Control | "pause">(id, boxes);
    setOver(other && `Overlaps ${other === "pause" ? "Pause" : CONTROL_NAMES[other]}. Move one of them.`);
    // The panel makes way for what was just put under it, if there is more room at the other end.
    const own = panel.current!.getBoundingClientRect(), box = boxes[id]!, shift = frame.top + frame.bottom - own.top - own.bottom;
    const opposite = { left: own.left, right: own.right, top: own.top + shift, bottom: own.bottom + shift };
    if (hides(opposite, box) < hides(own, box)) setLow(!low);
    setBefore(null);
    useTouchLayout.setState({ layout });
  };
  const change = (by: (place: Place) => Place) => {
    const layout = current();
    keep(put(layout, chosen, by(layout[chosen])), chosen);
  };
  const choose = (id: Control) => {
    if (id !== chosen) setOver(null);
    setChosen(id);
  };

  const press = (event: PointerEvent) => {
    if (panel.current!.contains(event.target as Node)) return;
    // The buttons do nothing here but move.
    event.stopPropagation();
    if (event.button !== 0 || finger.current) return;
    const buttons = [...field.current!.querySelectorAll<HTMLElement>("[data-control]:not([data-away])")];
    // The map and the dial lie under the buttons, so a button over them is taken first.
    buttons.sort((a, b) => Number(isDisplay(a)) - Number(isDisplay(b)));
    const index = padUnder(buttons.map(each => each.getBoundingClientRect()), event.clientX, event.clientY);
    if (index < 0) return;
    const control = buttons[index].dataset.control as Control;
    choose(control);
    root.current!.setPointerCapture(event.pointerId);
    finger.current = { id: event.pointerId, control, x: event.clientX, y: event.clientY, from: current(), to: null };
  };
  const move = (event: PointerEvent) => {
    const now = finger.current;
    if (now?.id !== event.pointerId) return;
    const x = event.clientX - now.x, y = event.clientY - now.y;
    if (!now.to && Math.hypot(x, y) < SLACK) return;
    const frame = screen(), from = now.from[now.control];
    now.to = put(now.from, now.control, { ...from, x: from.x + x / frame.width, y: from.y + y / frame.height });
    setDragged(now.to);
  };
  const drop = (event: PointerEvent) => {
    const now = finger.current;
    if (now?.id !== event.pointerId) return;
    finger.current = null;
    setDragged(null);
    if (now.to) keep(now.to, now.control);
  };

  const dress = (id: Control) => {
    const away = !manual && (id === "shiftDown" || id === "shiftUp");
    return {
      style: { ...placeOf(id, shown), ...(away && { visibility: "hidden" as const }) }, "aria-label": CONTROL_NAMES[id], "aria-pressed": id === chosen,
      "data-control": id, "data-away": away || undefined, "data-item": away ? undefined : "", "data-first": id === "throttle" || undefined,
    };
  };
  const round = (id: Control, name: string, icon: ReactNode) => <button type="button" {...dress(id)} className={`${hud.pause} ${name}`}>{icon}</button>;
  const size = shown.layout?.[chosen]?.size ?? 1, usual = !saved.layout && saved.opacity === 1;
  return <div ref={root} className={`${styles.overlay} ${road ? styles.over : ""}`} role="dialog" aria-modal="true" aria-labelledby="touch-title"
    onPointerDownCapture={press} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onLostPointerCapture={drop}
    onClickCapture={event => {
      const id = (event.target as Element).closest<HTMLElement>("[data-control]")?.dataset.control as Control | undefined;
      if (!id) return;
      event.stopPropagation();
      // A finger has chosen already. This is Enter, or a controller.
      if (event.detail === 0) choose(id);
    }}>
    <div ref={field} className={`${hud.hud} ${styles.field}`} data-placed={shown.layout !== null || undefined} data-manual={manual || undefined}>
      {/* It stays where it is, and is here so that nothing is put over it unawares. */}
      <div className={hud.routeMessage} aria-hidden="true"><p><span className={hud.area}>Place name</span><span>KM 0.0</span></p></div>
      {/* As large as the real ones, which share these classes and view boxes. */}
      <button type="button" {...dress("map")} className={`${hud.minimap} ${styles.display}`}>
        <svg className={hud.overview} viewBox={`0 0 ${OVERVIEW.width} ${OVERVIEW.height}`} aria-hidden="true"><rect x=".5" y=".5" width={OVERVIEW.width - 1} height={OVERVIEW.height - 1} rx="7" /><path d={overviewPath} /></svg>
        <svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="90" /><text x="100" y="108">Map</text></svg>
      </button>
      <button type="button" {...dress("dial")} className={`${hud.gauge} ${styles.display}`}>
        <svg viewBox="0 0 225 210" aria-hidden="true"><circle cx="110" cy="110" r="96" /><text x="110" y="118">Speed</text></svg>
      </button>
      <PadShapes dress={dress} horn />
      <Shifts dress={dress} />
      <button type="button" {...dress("pack")} className={`${hud.packSlot} ${pack.slot}`}><PackPicture pack="turbo" /></button>
      {round("lookBack", hud.lookBack, <Undo2 size={20} aria-hidden="true" />)}
      {round("camera", hud.camera, <SwitchCamera size={20} aria-hidden="true" />)}
      {round("radio", hud.radio, <Radio size={20} aria-hidden="true" />)}
      <span className={`${hud.pause} ${styles.fixed}`} data-fixed aria-hidden="true">II</span>
    </div>
    <div ref={panel} className={styles.panel} data-low={low || undefined} data-dragging={dragged !== null || undefined}>
      <div className={styles.head}>
        <h1 id="touch-title" className="sr-only">Touch layout</h1>
        <p><strong>{CONTROL_NAMES[chosen]}</strong> <span role="status" data-problem={over ? "" : undefined}>{over ?? NOTES[chosen] ?? "Drag anything to move it."}</span></p>
        <button type="button" data-item className={styles.tool} onClick={() => setLow(!low)} aria-label={low ? "Move this panel up" : "Move this panel down"}>{low ? <PanelTop size={20} aria-hidden="true" /> : <PanelBottom size={20} aria-hidden="true" />}</button>
      </div>
      <div className={styles.tools}>
        <Turner label="Size" value={size} range={SIZE} onTurn={by => change(place => ({ ...place, size: turn(place.size, by, SIZE) }))} />
        <Turner label="Opacity, all" value={saved.opacity} range={OPACITY} onTurn={by => { setBefore(null); useTouchLayout.setState({ opacity: turn(saved.opacity, by, OPACITY) }); }} />
        <div className={styles.arrows} role="group" aria-label={`Move ${CONTROL_NAMES[chosen]}`}>
          {WAYS.map(([way, x, y, Icon]) => <button key={way} type="button" data-item className={styles.tool} aria-label={`Move ${way}`}
            onClick={() => { const { width, height } = screen(); change(place => ({ ...place, x: place.x + x * NUDGE / width, y: place.y + y * NUDGE / height })); }}><Icon size={20} aria-hidden="true" /></button>)}
        </div>
      </div>
      <div className={styles.ends}>
        <button type="button" data-item className={menu.button} aria-disabled={usual && !before} onClick={() => {
          setOver(null);
          if (before) { useTouchLayout.setState(before); setBefore(null); }
          else if (!usual) { setBefore({ layout: saved.layout, opacity: saved.opacity }); useTouchLayout.setState(USUAL); }
        }}>{before ? "Undo reset" : "Reset all"}</button>
        <button type="button" data-item className={`${menu.button} ${menu.primary}`} onClick={onClose}>Done</button>
      </div>
    </div>
  </div>;
}
