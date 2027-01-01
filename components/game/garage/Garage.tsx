"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import { Html, useGLTF } from "@react-three/drei";
import { Ban, Check, ChevronLeft, Rotate3D, RotateCcw } from "lucide-react";
import { carDetail } from "../models/mergeCar";
import { useQuality } from "../graphics/useGraphicsStore";
import { inputHints } from "../ui/inputHints";
import { MenuBoard } from "../ui/MenuBoard";
import { MenuStatus } from "../ui/MenuStatus";
import { useMenuKeys } from "../ui/useMenuKeys";
import { usePad } from "../ui/usePad";
import { useTouch } from "../ui/useTouch";
import menu from "../ui/menu.module.css";
import { rideOf, rideText, type Ride } from "./carClass";
import { CAR_IDS, CARS, carOf, setupOf } from "./cars";
import { CAR_LIVERIES, CATALOG, CATEGORIES, DEFAULT_BUILD, isPolice, liveryOf, MAX_PLATE, PAINTS, typedPlate, validateBuild, type Category, type Livery } from "./catalog";
import { FIXED, saveBuild } from "./changeCar";
import { followGivenBack } from "./lendCar";
import { mixOf, PaintMixer, paintOf, type Mix } from "./PaintMixer";
import { useGarageStore } from "./useGarageStore";
import { WorkshopScene } from "./WorkshopScene";
import { useEnginePreview } from "./useEnginePreview";
import { workshopTime } from "./workshopBay";
import styles from "./Garage.module.css";

const Message = ({ children }: { children: string }) => <Html center><p role="status" className={`${menu.strip} ${styles.message}`}>{children}</p></Html>;

type CardProps = {
  name: string; detail?: ReactNode; art?: ReactNode;
  /** Shows its class and points. */
  ride?: Ride;
  /** The one that stands out: what the car wears, or where the focus is among the categories. */
  lit: boolean;
  /** Something the car wears or not, rather than a way to more cards. */
  choice?: boolean;
  onFocus?: () => void; run: () => void;
};

/** One card of the dock, at every level of the menu. */
function Card({ name, detail, art, ride, lit, choice = false, onFocus, run }: CardProps) {
  return <button type="button" data-item data-first={lit || undefined} data-current={lit || undefined} aria-pressed={choice ? lit : undefined}
    className={styles.card} onFocus={onFocus} onClick={run}>
    {art}
    <strong>{name}</strong>
    {ride && <span className={styles.points}><span className="sr-only">class </span>{rideText(ride)}</span>}
    {detail && <small>{detail}</small>}
    {choice && lit && <Check className={styles.fitted} size={18} strokeWidth={3} aria-hidden="true" />}
  </button>;
}

const RAINBOW = "linear-gradient(90deg, #f33, #fc3, #3c5, #3cf, #54f, #f3c)";

const LIVERY_TEXT: Record<Livery, { name: string; detail: string }> = {
  normal: { name: "Normal", detail: "Your own paint and nothing on it." },
  polis: { name: "Polis", detail: "Malaysian police car with roof lights and siren." },
  spoon: { name: "Spoon Sports", detail: "Blue and yellow race car, number 95." },
  rally: { name: "Rally New Zealand", detail: "Proton's yellow works car, number 34." },
};

/** The text on the number plate. */
function PlateField({ plate, change }: { plate: string; change: (plate: string) => void }) {
  return <div className={styles.plateField}>
    <label className={menu.label} htmlFor="plate">Number plate</label>
    <input id="plate" data-item className={`${menu.field} ${styles.plate}`} autoComplete="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="done"
      placeholder="GTG 2024" maxLength={MAX_PLATE} value={plate} aria-describedby="plate-help" onChange={event => change(typedPlate(event.target.value))} />
    <p id="plate-help" className={`${menu.note} ${styles.note}`}>Up to {MAX_PLATE} letters, numbers and spaces. Leave it empty to drive without a plate. Friends in your room see it too.</p>
  </div>;
}

/** The cards in the dock: the categories first, then what each of them leads to. */
type Page = "main" | "car" | "body" | "finish" | "setup" | "paint" | "mix" | "livery" | "plate" | Category;

const TITLES = { main: "Customize", car: "Car select", body: "Body & Aero", finish: "Paint & Wrap", setup: "Performance", paint: "Paint", mix: "Own colour", livery: "Livery", plate: "Plate" };
const titleOf = (page: Page) => page in CATALOG ? CATALOG[page as Category].label : TITLES[page as keyof typeof TITLES];
const isPart = (page: Page): page is Category => page in CATALOG;
const above = (page: Page): Page => page === "mix" ? "paint" : isPart(page) ? "body" : page === "paint" || page === "livery" || page === "plate" ? "finish" : "main";

/** `driving`: a run waits, and `onDrive` goes back to it. */
export default function Garage({ onLeave, onDrive, driving }: { onLeave: () => void; onDrive: () => void; driving: boolean }) {
  const root = useRef<HTMLElement>(null);
  const [build, setBuild] = useState(() => validateBuild(useGarageStore.getState().build));
  const [chosen, setPage] = useState<Page>("main"), [refused, setRefused] = useState("");
  /** The lit card where the cards lead on. */
  const [at, setAt] = useState<string>("car");
  const dock = useRef<HTMLDivElement>(null);
  // The player's own colour stays here while another paint is looked at.
  const [mixing, setMixing] = useState(() => !PAINTS.some(({ color }) => color === build.paint));
  const [mix, setMix] = useState<Mix | null>(() => mixing ? mixOf(build.paint) : null);
  const paint = (color: string) => setBuild(now => ({ ...now, paint: color }));
  const changeMix = (next: Mix) => { setMix(next); setMixing(true); paint(paintOf(next)); };
  // On silver the colour slider would seem to do nothing, so the first mix is a strong colour.
  const mixOwn = () => { if (!mixing) changeMix(mix ?? { hue: mixOf(build.paint).hue, strength: 80, brightness: 50 }); };
  const car = carOf(build), { engine } = car, liveries = CAR_LIVERIES[build.car] ?? [];
  const { rev, notice } = useEnginePreview(car);
  const controller = usePad().connected;
  const { keys } = inputHints(controller, useTouch());
  const detail = carDetail(useQuality().vegetation);
  // The car for the road, so that it is there after Fit & drive.
  useEffect(() => { useGLTF.preload(car.files[detail]); }, [car, detail]);
  const wears = liveryOf(build);
  useEffect(() => followGivenBack(setBuild), []);
  // The car can change back under an open page that the own one does not have.
  const gone = chosen === "body" || isPart(chosen) ? car.id !== "s15" : chosen === "livery" ? !liveries.length : (chosen === "paint" || chosen === "mix") && wears !== "normal";
  const page = gone ? "main" : chosen;
  const go = (to: Page, lit = "") => { setPage(to); setAt(lit); };
  const back = () => go(above(page), page);
  const picture = (file: string) => <Image className={styles.picture} src={`/img/game/${file}.webp`} width={400} height={200} alt="" unoptimized loading="eager" />;
  const partArt = (id: Category, option: number) => CATALOG[id].options[option].name === "None" ? <Ban className={styles.none} strokeWidth={1.75} aria-hidden="true" /> : picture(`parts/${id}-${option}`);
  const icon = (id: string) => <span className={styles.art} data-icon={id} aria-hidden="true" />;
  const way = (id: Page, name: string, detail: string, art?: ReactNode) => <Card key={id} name={name} detail={detail} art={art} lit={at === id} onFocus={() => setAt(id)}
    run={() => go(id, id === "body" ? CATEGORIES[0] : id === "finish" ? (wears === "normal" ? "paint" : "livery") : "")} />;
  const categories: Page[] = ["car", ...(car.id === "s15" ? ["body" as const] : []), "finish", "setup"];
  useMenuKeys(root, page === "main" ? onLeave : back, {
    page: by => {
      let top = page;
      while (above(top) !== "main") top = above(top);
      const from = categories.indexOf(top === "main" ? at as Page : top);
      const to = categories[from < 0 ? (by > 0 ? 0 : categories.length - 1) : (from + by + categories.length) % categories.length];
      go(to, to === "body" ? CATEGORIES[0] : to === "finish" ? (wears === "normal" ? "paint" : "livery") : "");
    },
  });
  // Each level begins on what the car wears, or on the card that the player came back from.
  useEffect(() => {
    const first = dock.current?.querySelector<HTMLElement>("input") ?? dock.current?.querySelector<HTMLElement>("[data-first]");
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [page]);
  const cards = page === "main" ? [
    way("car", "Car Select", `Switch vehicle (${car.short})`, icon("car")),
    car.id === "s15" && way("body", "Body & Aero", "Bumpers, bonnet, wings", icon("body")),
    way("finish", "Paint & Wrap", liveries.length ? "Colors, livery, plates" : "Colors, number plate", icon("finish")),
    way("setup", "Performance", `${setupOf(build).name} setup`, icon("setup")),
    <Card key="exhaust" name="Exhaust Sound" detail="Press to rev the engine" art={icon("exhaust")} lit={at === "exhaust"} onFocus={() => setAt("exhaust")} run={rev} />,
  ] : page === "car"
    ? CAR_IDS.map(id => <Card key={id} choice name={CARS[id].name} detail={CARS[id].engine.name} ride={rideOf({ ...build, car: id })} lit={build.car === id} run={() => setBuild(now => ({ ...now, car: id }))} art={picture(`cars/${id}`)} />)
  : page === "body"
    ? CATEGORIES.map(id => way(id, CATALOG[id].label, CATALOG[id].options[build.parts[id]].name, partArt(id, build.parts[id])))
  : page === "finish" ? [
    wears === "normal" && way("paint", "Paint", mixing ? "Your own colour" : PAINTS.find(({ color }) => color === build.paint)?.name ?? "", <span className={styles.swatch} style={{ "--paint": build.paint } as CSSProperties} />),
    liveries.length > 0 && way("livery", "Livery", LIVERY_TEXT[wears].name, icon("finish")),
    way("plate", "Number plate", build.plate.trim() || "No plate", <span className={styles.plateArt} aria-hidden="true">{build.plate.trim() || "- - -"}</span>),
  ] : page === "setup"
    ? car.setups.map(({ id, name, detail: text }) => <Card key={id} choice name={name} detail={text} ride={{ car: car.id, setup: id }} lit={build.setups[car.id] === id} run={() => setBuild(now => ({ ...now, setups: { ...now.setups, [car.id]: id } }))} />)
  : page === "livery"
    ? liveries.map(id => <Card key={id} choice {...LIVERY_TEXT[id]} lit={wears === id} run={() => setBuild(now => ({ ...now, livery: id }))} />)
  : page === "paint" ? [
    ...PAINTS.map(({ name, color }) => <Card key={color} choice name={name} lit={!mixing && build.paint === color} run={() => { setMixing(false); paint(color); }}
      art={<span className={styles.swatch} style={{ "--paint": color } as CSSProperties} />} />),
    <Card key="own" choice name="Own colour" lit={mixing} run={() => { mixOwn(); go("mix"); }} art={<span className={styles.swatch} style={{ "--paint": mix ? paintOf(mix) : RAINBOW } as CSSProperties} />} />,
  ] : isPart(page)
    ? CATALOG[page].options.map(({ name }, index) => <Card key={index} choice name={name} art={partArt(page, index)} lit={build.parts[page] === index} run={() => setBuild(now => ({ ...now, parts: { ...now.parts, [page]: index } }))} />)
  : null;
  const shown = cards?.filter(Boolean);
  const note = page === "setup" && !car.drifts ? `No drift setup: this car pulls with ${car.drive === "Four-wheel drive" ? "all four" : "its front"} wheels, so the back stays in line.`
    : page === "livery" && isPolice(build) ? "Tap the horn for the roof lights and the siren, hold it for the horn." : "";
  const defaults = () => {
    setMixing(false);
    setBuild(now => ({ ...DEFAULT_BUILD, car: now.car, setups: now.setups, parts: now.car === "s15" ? DEFAULT_BUILD.parts : now.parts }));
  };
  const save = () => {
    if (!saveBuild(build)) return setRefused(FIXED);
    (driving ? onDrive : onLeave)();
  };
  return <section ref={root} role="dialog" aria-modal="true" aria-labelledby="workshop-title" className={`${menu.theme} ${styles.shop}`}>
    <div className={styles.stage}>
      <WorkshopScene build={build} loading={<Message>Loading the car...</Message>} failed={<Message>This car could not load. Trying again...</Message>} />
    </div>
    <MenuStatus compact timeOverride={workshopTime} />
    <MenuBoard className={styles.workshop} title="Workshop" titleId="workshop-title" onBack={onLeave} back="Leave without saving">
      <p className={styles.hint}><Rotate3D size={18} aria-hidden="true" /> Drag to orbit vehicle</p>
      <div ref={dock} className={styles.dock} data-page={page}>
        <div className={styles.dockBar}>
          <h2 id="workshop-category" className={styles.customize}>{titleOf(page)}</h2>
          <div className={styles.vehicle}>
            <strong>{car.maker} {car.name}</strong>
            <span>{engine.name}{car.id === "s15" && ` ${engine.detail}`} <span aria-hidden="true">|</span> {setupOf(build).name} <span aria-hidden="true">|</span> <span className="sr-only">Class </span>{rideText(rideOf(build))}</span>
          </div>
          <div className={styles.actions}>
            <button type="button" data-item aria-label="Original build" title="Original build" onClick={defaults}><RotateCcw aria-hidden="true" size={16} /><span>Original build</span></button>
            <button type="button" data-item onClick={save}><Check aria-hidden="true" size={18} />{driving ? "Fit & drive" : "Save car"}</button>
          </div>
        </div>
        <nav key={page} className={styles.cards} aria-labelledby="workshop-category"
          onKeyDown={event => {
            if (page !== "main" || event.key !== " " || event.altKey || event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            if (!event.repeat) rev();
          }}>
          {page !== "main" && <button type="button" data-item data-first={page === "plate" || page === "mix" || undefined} className={styles.back} onClick={back} aria-label={`Back to ${titleOf(above(page))}`}>
            <ChevronLeft size={30} strokeWidth={3} aria-hidden="true" /><strong>Back</strong>
          </button>}
          {page === "plate" && <PlateField plate={build.plate} change={plate => setBuild(now => ({ ...now, plate }))} />}
          {page === "mix" && mix && <PaintMixer mix={mix} change={changeMix} />}
          {shown && <div className={styles.row} style={{ "--cards": shown.length } as CSSProperties}>{shown}</div>}
          {note && <p className={`${menu.note} ${styles.note}`}>{note}</p>}
        </nav>
        {keys && <footer className={styles.hints}>
          <span><kbd>{keys.back}</kbd> Back</span>
          <span><kbd>{controller ? keys.select : "A D"}</kbd> Navigate</span>
          <span><kbd>{keys.confirm}</kbd> Select</span>
          <span><kbd>{keys.sections}</kbd> Category</span>
          {!controller && page === "main" && <span className={styles.revHint}><kbd>Space</kbd> Rev engine</span>}
          {!controller && <span><kbd>V</kbd> Orbit view</span>}
        </footer>}
        {(refused || notice) && <p role={refused ? "alert" : "status"} className={styles.soundNotice}>{refused || notice}</p>}
      </div>
    </MenuBoard>
  </section>;
}
