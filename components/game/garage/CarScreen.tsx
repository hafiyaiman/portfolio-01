"use client";

import { Suspense, useEffect, useState } from "react";
import { useGLTF } from "@react-three/drei";
import { useQuality } from "../graphics/useGraphicsStore";
import { LoadBoundary } from "../models/LoadBoundary";
import { carDetail } from "../models/mergeCar";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";
import { MenuScreen, resume } from "../ui/MenuScreen";
import { RowList } from "../ui/RowList";
import { openWorkshop } from "../ui/stage";
import styles from "../ui/Screens.module.css";
import { rideOf, rideText } from "./carClass";
import { CAR_IDS, CARS, setupOf } from "./cars";
import type { CarId } from "./catalog";
import { changeCar } from "./changeCar";
import { useGarageStore } from "./useGarageStore";

function Ready({ files, then }: { files: string[]; then: () => void }) {
  useGLTF(files);
  useEffect(then, [then]);
  return null;
}
function Failed({ then }: { then: () => void }) {
  useEffect(then, [then]);
  return null;
}

/** Another car in the middle of a drive. It is loaded before the swap, because the road is not drawn while a car is missing. */
export function CarScreen({ onBack }: { onBack: () => void }) {
  const build = useGarageStore(state => state.build), together = useRoomStore(({ status }) => inRoom(status)), detail = carDetail(useQuality().vegetation);
  const [wanted, setWanted] = useState<{ car: CarId; swap: () => void; failed: () => void } | null>(null), [notice, setNotice] = useState("");
  const choose = (car: CarId) => {
    if (car === build.car) return resume();
    setNotice(`Getting the ${CARS[car].name} ready...`);
    setWanted({ car, swap: () => { if (!changeCar(car)) onBack(); }, failed: () => setNotice(`The ${CARS[car].name} could not load. Trying again...`) });
  };
  const files = wanted && CARS[wanted.car].files[detail];
  return <MenuScreen title="Change car" about={`You keep your place and score${together ? ", and stay in the room" : ""}.`} onBack={onBack}>
    <div className={styles.carList}><RowList label="Cars" from={CARS[build.car].name} notice={notice} rows={[
      ...CAR_IDS.map(id => {
        const { maker, name, engine } = CARS[id], own = id === build.car, saved = { ...build, car: id };
        return { label: name, note: own ? "Driving now" : id === wanted?.car ? "Loading..." : engine.name, help: `${maker}, ${engine.detail}. ${setupOf(saved).name} setup, ${rideText(rideOf(saved))}.`, run: () => choose(id) };
      }),
      { label: "Workshop", note: "Paint, setup, parts", help: "Work on your car, then drive on from here.", run: openWorkshop },
    ]} /></div>
    {wanted && files && <LoadBoundary key={files[0]} files={files} retry={4000} fallback={<Failed then={wanted.failed} />}>
      <Suspense fallback={null}><Ready files={files} then={wanted.swap} /></Suspense>
    </LoadBoundary>}
  </MenuScreen>;
}
