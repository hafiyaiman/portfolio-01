"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Html, useGLTF } from "@react-three/drei";
import { Check } from "lucide-react";
import { carDetail } from "../models/mergeCar";
import { useQuality } from "../graphics/useGraphicsStore";
import { Board } from "../ui/Board";
import { useMenuKeys } from "../ui/useMenuKeys";
import menu from "../ui/menu.module.css";
import { rideOf, rideText, type Ride } from "./carClass";
import { CAR_IDS, CARS, carOf } from "./cars";
import { CAR_LIVERIES, CATALOG, CATEGORIES, DEFAULT_BUILD, isPolice, liveryOf, MAX_PLATE, PAINTS, typedPlate, validateBuild, type Category, type Livery } from "./catalog";
import { FIXED, saveBuild } from "./changeCar";
import { followGivenBack } from "./lendCar";
import { mixOf, PaintMixer, paintOf, type Mix } from "./PaintMixer";
import { useGarageStore } from "./useGarageStore";
import { WorkshopScene } from "./WorkshopScene";
import styles from "./Garage.module.css";

const Message = ({ children }: { children: string }) => <Html center><p role="status" className={`${menu.strip} ${styles.message}`}>{children}</p></Html>;

function Option({ name, detail, ride, fitted, swatch, choose }: { name: string; detail?: ReactNode; /** Shows its class and points. */ ride?: Ride; fitted: boolean; swatch?: string; choose: () => void }) {
  return <button type="button" data-item data-first={fitted || undefined} aria-pressed={fitted}
    className={`${menu.row} ${styles.option} ${swatch ? styles.paint : ""} ${fitted ? menu.picked : ""}`}
    style={swatch ? { "--paint": swatch } as CSSProperties : undefined} onClick={choose}>
    <span className={ride && styles.rated}><strong>{name}</strong>{ride && <span className={styles.points}><span className="sr-only">class </span>{rideText(ride)}</span>}{detail && <small>{detail}</small>}</span>
    {fitted && <Check size={20} aria-hidden="true" />}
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
  return <div>
    <label className={menu.label} htmlFor="plate">Number plate</label>
    <input id="plate" data-item className={`${menu.field} ${styles.plate}`} autoComplete="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="done"
      placeholder="GTG 2024" maxLength={MAX_PLATE} value={plate} aria-describedby="plate-help" onChange={event => change(typedPlate(event.target.value))} />
    <p id="plate-help" className={`${menu.note} ${styles.note}`}>Up to {MAX_PLATE} letters, numbers and spaces. Leave it empty to drive without a plate. Friends in your room see it too.</p>
  </div>;
}

type Page = Category | "car" | "setup" | "paint" | "livery" | "plate";

/** `driving`: a run waits, and `onDrive` goes back to it. */
export default function Garage({ onLeave, onDrive, driving }: { onLeave: () => void; onDrive: () => void; driving: boolean }) {
  const root = useRef<HTMLElement>(null);
  const [build, setBuild] = useState(() => validateBuild(useGarageStore.getState().build));
  const [chosen, setPage] = useState<Page>("car"), [notice, setNotice] = useState("");
  // The player's own colour stays here while another paint is looked at.
  const [mixing, setMixing] = useState(() => !PAINTS.some(({ color }) => color === build.paint));
  const [mix, setMix] = useState<Mix | null>(() => mixing ? mixOf(build.paint) : null);
  const paint = (color: string) => setBuild(now => ({ ...now, paint: color }));
  const changeMix = (next: Mix) => { setMix(next); setMixing(true); paint(paintOf(next)); };
  // On silver the colour slider would seem to do nothing, so the first mix is a strong colour.
  const mixOwn = () => { if (!mixing) changeMix(mix ?? { hue: mixOf(build.paint).hue, strength: 80, brightness: 50 }); };
  const car = carOf(build), { engine } = car, liveries = CAR_LIVERIES[build.car] ?? [];
  const detail = carDetail(useQuality().vegetation);
  // The car for the road, so that it is there after Fit & drive.
  useEffect(() => { useGLTF.preload(car.files[detail]); }, [car, detail]);
  useEffect(() => followGivenBack(setBuild), []);
  useMenuKeys(root, onLeave);
  useEffect(() => { root.current?.querySelector<HTMLElement>(`.${styles.option}[aria-pressed=true]`)?.focus({ preventScroll: true }); }, []);
  // The body parts were made for the S15.
  const parts = build.car === "s15" ? CATEGORIES : [];
  const pages: { id: Page; label: string }[] = [{ id: "car", label: "Car" }, { id: "setup", label: "Setup" }, ...(liveries.length ? [{ id: "livery" as const, label: "Livery" }] : []), ...(liveryOf(build) !== "normal" ? [] : [{ id: "paint" as const, label: "Paint" }]), { id: "plate", label: "Plate" }, ...parts.map(id => ({ id, label: CATALOG[id].label }))];
  // The car can change back under an open page that the own one does not have.
  const page = pages.some(({ id }) => id === chosen) ? chosen : "car";
  const options = page === "car"
    ? CAR_IDS.map(id => <Option key={id} name={`${CARS[id].name}, ${CARS[id].engine.name}`} detail={CARS[id].engine.detail} ride={rideOf({ ...build, car: id })} fitted={build.car === id} choose={() => setBuild(now => ({ ...now, car: id }))} />)
    : page === "setup"
      ? car.setups.map(({ id, name, detail: text }) => <Option key={id} name={name} detail={text} ride={{ car: car.id, setup: id }} fitted={build.setups[car.id] === id} choose={() => setBuild(now => ({ ...now, setups: { ...now.setups, [car.id]: id } }))} />)
    : page === "livery"
      ? liveries.map(id => <Option key={id} {...LIVERY_TEXT[id]} fitted={liveryOf(build) === id} choose={() => setBuild(now => ({ ...now, livery: id }))} />)
    : page === "plate"
      ? null
    : page === "paint"
      ? [
        ...PAINTS.map(({ name, color }) => <Option key={color} name={name} swatch={color} fitted={!mixing && build.paint === color} choose={() => { setMixing(false); paint(color); }} />),
        <Option key="own" name="Your own colour" swatch={mix ? paintOf(mix) : RAINBOW} fitted={mixing} choose={mixOwn} />,
      ]
      : CATALOG[page].options.map(({ name }, index) => <Option key={`${page}-${index}`} name={name} fitted={build.parts[page] === index} choose={() => setBuild(now => ({ ...now, parts: { ...now.parts, [page]: index } }))} />);
  const defaults = () => {
    setMixing(false);
    setBuild(now => ({ ...DEFAULT_BUILD, car: now.car, setups: now.setups, parts: now.car === "s15" ? DEFAULT_BUILD.parts : now.parts }));
  };
  const save = () => {
    if (!saveBuild(build)) return setNotice(FIXED);
    (driving ? onDrive : onLeave)();
  };
  return <section ref={root} role="dialog" aria-modal="true" aria-label="Workshop" className={`${menu.theme} ${styles.shop}`}>
    <div className={styles.stage}>
      <WorkshopScene build={build} loading={<Message>Loading the car...</Message>} failed={<Message>This car could not load. Trying again...</Message>} />
      <div className={styles.overlay}>
        <dl className={styles.facts}>
          <div><dt>Car</dt><dd>{car.name}</dd></div>
          <div><dt>Maker</dt><dd>{car.maker}</dd></div>
          <div><dt>Engine</dt><dd>{engine.name}</dd></div>
          <div><dt>Drive</dt><dd>{car.drive}</dd></div>
          <div><dt>Class</dt><dd>{rideText(rideOf(build))}</dd></div>
        </dl>
        <p className={styles.hint}>Drag to orbit the car.</p>
      </div>
    </div>
    <Board className={styles.sign} title="Workshop" leave={{ label: "Leave without saving", run: onLeave, back: true }}
      sections={{ label: "Workshop pages", list: pages, at: page, go: id => setPage(id as Page) }}
      foot={<>
        {notice && <p role="alert" className={`${menu.note} ${styles.refused}`}>{notice}</p>}
        <button type="button" data-item className={`${menu.button} ${styles.foot}`} onClick={defaults}>Original build</button>
        <button type="button" data-item className={`${menu.button} ${menu.primary} ${styles.foot}`} onClick={save}>{driving ? "Fit & drive" : "Save car"}</button>
      </>}>
      <div key={page} className={menu.scroll}>
        {page === "plate" ? <PlateField plate={build.plate} change={plate => setBuild(now => ({ ...now, plate }))} /> : <div className={`${menu.rows} ${page === "paint" ? styles.paints : ""}`} role="group" aria-label={pages.find(({ id }) => id === page)?.label}>{options}</div>}
        {page === "paint" && mixing && mix && <PaintMixer mix={mix} change={changeMix} />}
        {page === "setup" && !car.drifts && <p className={`${menu.note} ${styles.note}`}>No drift setup: this car pulls with {car.drive === "Four-wheel drive" ? "all four" : "its front"} wheels, so the back stays in line.</p>}
        {page !== "car" && page !== "setup" && page !== "plate" && <p className={`${menu.note} ${styles.note}`}>This changes the look only, not how the car drives.</p>}
        {page === "livery" && isPolice(build) && <p className={`${menu.note} ${styles.note}`}>Tap the horn for the roof lights and the siren, hold it for the horn.</p>}
        {page === "car" && driving && <p className={`${menu.note} ${styles.note}`}>Your run goes on where you left it.</p>}
      </div>
    </Board>
  </section>;
}
