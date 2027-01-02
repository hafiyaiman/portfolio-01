"use client";

import { ChaseHud } from "../chase/ChaseScreen";
import { useChaseStore } from "../chase/useChaseStore";

import { useEffect, useId, useRef, type CSSProperties, type Ref } from "react";
import { Pause, SwitchCamera, Undo2, Users, Volume2, Wifi, WifiHigh, WifiLow, WifiOff } from "lucide-react";
import { useGameStore, type Telemetry } from "../stores/useGameStore";
import { useTouchLayout } from "../stores/useTouchLayout";
import { useShiftsByHand } from "../physics/gears";
import { clearDrivingInput, drivingInput } from "../physics/useDrivingInput";
import { FpsCounter } from "./FpsCounter";
import { MapCredits } from "./MapCredits";
import { MenuScreens } from "./MenuScreens";
import { closeScreens } from "./menuStore";
import { PauseMenu } from "./PauseMenu";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { useAudioStore } from "../audio/useAudioStore";
import { useGraphicsStore, useQuality } from "../graphics/useGraphicsStore";
import { net, remotes, serverClock } from "../multiplayer/connection";
import { MAX_PLAYERS, playerNumber } from "../multiplayer/protocol";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { RadioButton, RadioDial } from "../radio/RadioDial";
import { cameraOf } from "../camera/cameraModes";
import { useCockpitStore } from "../cockpit/useCockpitStore";
import { useCameraStore } from "../camera/useCameraStore";
import { carBody } from "../physics/carBody";
import { temperatureNow } from "../weather/useWeatherStore";
import { wetWords } from "../physics/roadGrip";
import { HuntHud } from "../hunt/HuntHud";
import { TandemHud } from "../tandem/TandemHud";
import { useTandemStore } from "../tandem/tandemControl";
import { useHuntStore } from "../hunt/huntControl";
import { PackHud } from "../packs/PackHud";
import { RaceHud } from "../race/RaceHud";
import { othersRace, useRaceStore, viewOf } from "../race/useRaceStore";
import { roomBadge, roomNews } from "./friendsRows";
import { FRIEND_DOT, nearbyPath, OVERVIEW, overviewPath, overviewPoint, ROUND_SCALE, roundMapPoint } from "./routeMap";
import { CameraNotice } from "./CameraNotice";
import { CrashSign } from "./CrashSign";
import { SamanNotice } from "../awas/SamanNotice";
import { TollNotice } from "./TollNotice";
import { TouchPads, type Dress } from "./TouchPads";
import { placeOf, type Control } from "./touchLayout";
import { useTouch } from "./useTouch";
import { hudInterval, writeAttribute, writeText } from "./hudWrite";
import { localCar } from "../multiplayer/localCar";
import { HIGH_BEAM } from "./highBeamSign";
import styles from "./SimpleGameHUD.module.css";
import { EmoteButton, RoomEmotes } from "./RoomEmotes";

// The round map's line is redrawn before the car reaches the end of it.
const MAP_REACH = 450, MAP_REDRAW = 100;
const dialStart = 135;
const dialSweep = 225;
// Server and browser disagree on the last digits of sines, which React reports as a mismatch.
const fixed = (value: number) => Math.round(value * 1000) / 1000;
/** The dial ends at 8,000 rpm, or at 9,000 for an engine that turns faster. */
const dialEnd = (redline: number) => redline > 8000 ? 9000 : 8000;
const rpmAngle = (rpm: number, end: number) => dialStart + Math.max(0, Math.min(end, rpm)) / end * dialSweep;
function dialPoint(radius: number, angle: number) {
  const radians = angle * Math.PI / 180;
  return [fixed(110 + Math.cos(radians) * radius), fixed(110 + Math.sin(radians) * radius)];
}
function dialArc(radius: number, from: number, to: number) {
  const a = dialPoint(radius, from), b = dialPoint(radius, to);
  return `M${a[0]} ${a[1]} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${b[0]} ${b[1]}`;
}
const ticksTo = (end: number) => Array.from({ length: end / 200 + 1 }, (_, i) => {
  const angle = rpmAngle(i * 200, end);
  return { i, inner: dialPoint(i % 5 === 0 ? 82 : 88, angle), outer: dialPoint(95, angle), label: dialPoint(71, angle) };
});
const boostScale = 0.85;
// Keep the boost rim outside the RPM dial with a consistent gap as the HUD scales.
const boostCenter = dialPoint(96 + 37 * boostScale + 10, -56);
const boostTransform = `translate(${fixed(boostCenter[0] - 50 * boostScale)} ${fixed(boostCenter[1] - 47 * boostScale)}) scale(${boostScale})`;
const boostAngle = (boost: number) => 190 + (Math.max(-1, Math.min(2, boost)) + 1) / 3 * 240;
const boostPoint = (radius: number, angle: number) => {
  const radians = angle * Math.PI / 180;
  return [fixed(50 + Math.cos(radians) * radius), fixed(47 + Math.sin(radians) * radius)];
};
const boostArc = (from: number, to: number) => {
  const a = boostPoint(37, boostAngle(from)), b = boostPoint(37, boostAngle(to));
  return `M${a[0]} ${a[1]} A37 37 0 ${boostAngle(to) - boostAngle(from) > 180 ? 1 : 0} 1 ${b[0]} ${b[1]}`;
};
const boostTicks = Array.from({ length: 13 }, (_, i) => ({
  value: -1 + i / 4,
  inner: boostPoint(i % 4 === 0 ? 28 : 32, boostAngle(-1 + i / 4)),
  outer: boostPoint(37, boostAngle(-1 + i / 4)),
  label: boostPoint(22, boostAngle(-1 + i / 4)),
}));

/** One hidden dot per seat in the room. The map update moves them. */
const FriendDots = ({ ref, radius }: { ref: Ref<SVGGElement>; radius: number }) => <g ref={ref} aria-hidden="true">
  {Array.from({ length: MAX_PLAYERS }, (_, slot) => <g key={slot} style={{ display: "none" }}>
    <circle r={radius} fill="#ffb13f" stroke="#11262c" strokeWidth={radius / 7} />
    <text y={radius * 0.5} textAnchor="middle" fill="#11262c" fontSize={radius * 1.45} fontWeight="700" style={{ textShadow: "none" }}>{playerNumber(slot)}</text>
  </g>)}
</g>;

function placeDots(dots: SVGGElement | null, point: (x: number, z: number) => readonly [number, number]) {
  const now = serverClock.now(net.now());
  for (let slot = 0; slot < MAX_PLAYERS; slot++) {
    const dot = dots?.children[slot] as SVGGElement | undefined, track = remotes.get(slot)?.track;
    if (!dot) continue;
    const seen = track?.latest && track.onRoad(now);
    if ((dot.style.display === "") !== !!seen) dot.style.display = seen ? "" : "none";
    if (!seen) continue;
    const [x, y] = point(track.latest!.position[0], track.latest!.position[2]);
    writeAttribute(dot, "transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  }
}

/** Dim until a driving aid is at work. */
const AidLamp = ({ ref, name, x }: { ref: Ref<SVGGElement>; name: string; x: number }) => <g ref={ref} opacity="0.25" aria-hidden="true">
  <rect x={x} y="130" width="28" height="14" rx="3" fill="var(--pick)" />
  <text x={x + 14} y="140.5" textAnchor="middle" fill="#11262c" fontSize="10" fontWeight="700" style={{ textShadow: "none" }}>{name}</text>
</g>;

function RacingTelemetry({ dress }: { dress: Dress }) {
  const build = useGarageStore(state => state.build), { drifts, aids, engine: { redline } } = carOf(build), end = dialEnd(redline);
  const inside = useCockpitStore(state => state.inside);
  const abs = useRef<SVGGElement>(null), stability = useRef<SVGGElement>(null);
  // The race puts its own words where the score is.
  const hunted = useHuntStore(({ view }) => view !== "off"), paired = useTandemStore(({ view }) => view !== "off"), racing = useRaceStore(state => viewOf(state) !== null) || hunted || paired;
  const accompanied = useRoomStore(state => state.players.length > 0);
  const overviewFriends = useRef<SVGGElement>(null), mapFriends = useRef<SVGGElement>(null);
  const area = useRef<HTMLSpanElement>(null), kilometre = useRef<HTMLElement>(null), temperature = useRef<HTMLElement>(null);
  const road = useRef<SVGPathElement>(null), roadShade = useRef<SVGPathElement>(null), overviewCar = useRef<SVGCircleElement>(null);
  const mapId = useId().replace(/:/g, "");
  const map = useRef<SVGGElement>(null), car = useRef<SVGGElement>(null);
  const speed = useRef<SVGTextElement>(null), gear = useRef<SVGTextElement>(null);
  const needle = useRef<SVGGElement>(null), description = useRef<SVGDescElement>(null);
  const score = useRef<HTMLSpanElement>(null), multiplier = useRef<HTMLSpanElement>(null);
  const scoreBox = useRef<HTMLDivElement>(null);
  const boostNeedle = useRef<SVGGElement>(null);
  const highBeam = useRef<SVGPathElement>(null);
  const interval = useRef(0);
  const { effects } = useQuality();
  useEffect(() => { interval.current = hudInterval(effects); }, [effects]);
  useEffect(() => {
    let describedAt = 0;
    let drawn: { x: number; z: number } | null = null;
    const updateRoute = ({ positionX: x, positionZ: z, heading, routeDistance, area: name }: Telemetry) => {
      writeAttribute(map.current, "transform", `translate(100 100) scale(${ROUND_SCALE}) translate(${(-x).toFixed(1)} ${(-z).toFixed(1)})`);
      writeAttribute(car.current, "transform", `rotate(${(heading * 180 / Math.PI).toFixed(1)} 100 100)`);
      if (!drawn || Math.hypot(x - drawn.x, z - drawn.z) > MAP_REDRAW) {
        drawn = { x, z };
        const path = nearbyPath(x, z, MAP_REACH);
        road.current?.setAttribute("d", path);
        roadShade.current?.setAttribute("d", path);
      }
      const [cx, cy] = overviewPoint(x, z);
      writeAttribute(overviewCar.current, "cx", cx.toFixed(1));
      writeAttribute(overviewCar.current, "cy", cy.toFixed(1));
      placeDots(overviewFriends.current, overviewPoint);
      placeDots(mapFriends.current, (friendX, friendZ) => roundMapPoint(friendX - x, friendZ - z));
      writeText(area.current, name);
      writeText(kilometre.current, `KM ${(routeDistance / 1000).toFixed(1)}`);
      const height = carBody.current?.translation().y;
      if (height !== undefined) writeText(temperature.current, `, ${Math.round(temperatureNow(height))}°C${wetWords(useGameStore.getState().grip)}`);
    };
    const update = () => {
      const state = useGameStore.getState();
      const speedValue = Math.round(Math.max(0, state.speed));
      const gearValue = state.gear === -1 ? "R" : state.gear === 0 ? "N" : String(state.gear);
      const idling = state.rpm <= 1200 && state.throttle < 0.02;
      const boost = !idling && Number.isFinite(state.boost) ? Math.max(-1, Math.min(2, state.boost)) : 0;
      writeAttribute(boostNeedle.current, "transform", `rotate(${boostAngle(boost).toFixed(1)} 50 47)`);
      writeAttribute(abs.current, "opacity", state.abs ? "1" : "0.25");
      writeAttribute(stability.current, "opacity", state.stability ? "1" : "0.25");
      writeAttribute(highBeam.current, "visibility", localCar.state.highBeam ? "visible" : "hidden");
      writeText(speed.current, String(speedValue).padStart(3, "0"));
      writeText(gear.current, gearValue);
      writeAttribute(needle.current, "transform", `rotate(${rpmAngle(state.rpm, dialEnd(carOf(useGarageStore.getState().build).engine.redline)).toFixed(1)} 110 110)`);
      // Right after a reset the car's place on the route is not known yet.
      if (state.area) updateRoute(state);
      writeText(score.current, Math.floor(state.score).toLocaleString());
      writeText(multiplier.current, state.drifting ? `Drift x${state.multiplier.toFixed(1)}` : "Drift points");
      if (scoreBox.current) scoreBox.current.dataset.state = state.drifting ? "drifting" : state.score >= 1 ? "kept" : "empty";
      if (description.current && performance.now() - describedAt > 1000) {
        description.current.textContent = `${speedValue} kilometres per hour, gear ${gearValue}, ${Math.round(state.rpm)} RPM, turbo boost ${boost.toFixed(2)} bar${state.abs ? ", anti-lock brakes working" : ""}${state.stability ? ", stability control working" : ""}${localCar.state.highBeam ? ", high beam on" : localCar.state.lightsOff ? ", lights off" : ""}.`;
        describedAt = performance.now();
      }
    };
    // Physics can publish several times before a single browser paint.
    // Read the latest telemetry once, rather than rewriting SVG on every substep.
    let frame: number | null = null, updatedAt = -Infinity;
    const unsubscribe = useGameStore.subscribe(() => {
      if (frame !== null) return;
      frame = requestAnimationFrame(now => {
        frame = null;
        // Driving publishes every frame, so the next one catches up.
        if (now - updatedAt < interval.current - 4) return;
        updatedAt = now;
        update();
      });
    });
    update();
    return () => {
      unsubscribe();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);
  return <>
    <div className={styles.routeMessage}><p><span ref={area} className={styles.area}>Genting Highlands</span><span><b ref={kilometre}>KM 0.0</b><small> from Genting Sempah</small><b ref={temperature} /></span></p></div>
    {drifts && !racing && <div ref={scoreBox} className={styles.score} data-state="empty" aria-label="Drift points">
      <span ref={score} className={styles.scoreNumber}>0</span>
      <span ref={multiplier} className={styles.scoreLabel}>Drift points</span>
    </div>}
    <div className={styles.minimap} style={dress("map").style}>
      <svg className={styles.overview} viewBox={`0 0 ${OVERVIEW.width} ${OVERVIEW.height}`} role="img" aria-label={`Whole route from Genting Sempah at the bottom to the resort loop at the top. Your car is the cyan dot.${accompanied ? " Friends are the numbered dots." : ""}`}>
        <rect x=".5" y=".5" width={OVERVIEW.width - 1} height={OVERVIEW.height - 1} rx="7" fill="#16272a" fillOpacity=".2" stroke="white" strokeOpacity=".3" strokeWidth=".7" />
        <path d={overviewPath} fill="none" stroke="#1c282a" strokeOpacity=".5" strokeWidth="3.2" strokeLinejoin="round" />
        <path d={overviewPath} fill="none" stroke="white" strokeWidth="1.4" strokeLinejoin="round" />
        <FriendDots ref={overviewFriends} radius={8} />
        <circle ref={overviewCar} cx="-10" cy="-10" r="3.6" fill="#37e5e7" stroke="#11262c" strokeWidth="1.2" />
      </svg>
      <svg viewBox="0 0 200 200" role="img" aria-label={`Map of the road nearby, north up. Your car is the cyan arrow.${accompanied ? " Friends are the numbered dots, on the rim when they are farther away." : ""}`}>
        <defs><clipPath id={mapId}><circle cx="100" cy="100" r="89" /></clipPath></defs>
        <circle cx="100" cy="100" r="90" fill="#16272a" fillOpacity=".2" stroke="white" strokeOpacity=".3" />
        <g clipPath={`url(#${mapId})`}>
          <path d="M0 65H200M0 135H200M65 0V200M135 0V200" stroke="white" strokeOpacity=".08" />
          <g ref={map} transform="translate(100 100) scale(.28)">
            <path ref={roadShade} fill="none" stroke="#1c282a" strokeOpacity=".4" strokeWidth="8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            <path ref={road} fill="none" stroke="white" strokeOpacity=".88" strokeWidth="4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </g>
        </g>
        <text x="100" y="25" textAnchor="middle" fill="white" fontSize="11">N</text>
        <FriendDots ref={mapFriends} radius={FRIEND_DOT} />
        <circle cx="100" cy="100" r="12" fill="#11262c" fillOpacity=".45" />
        <g ref={car}><path d="m100 88 8 19-8-4-8 4Z" fill="#37e5e7" stroke="white" strokeWidth="2" /></g>
      </svg>
    </div>
    <div className={styles.gauge} data-inside={inside || undefined} style={dress("dial").style}>
      <svg viewBox="0 0 225 210" role="img" aria-label="Speedometer">
        <desc ref={description}>Speed in kilometres per hour, gear, engine RPM and turbo boost in bar.</desc>
        <g transform={boostTransform} aria-hidden="true">
        <path d={boostArc(-1, 2)} fill="none" stroke="white" strokeOpacity=".4" strokeWidth="2" />
        <path d={boostArc(1.5, 2)} fill="none" stroke="#ef3154" strokeWidth="3" />
        {boostTicks.map(t => <g key={t.value}>
          <line x1={t.inner[0]} y1={t.inner[1]} x2={t.outer[0]} y2={t.outer[1]} stroke={t.value >= 1.5 ? "#ff4164" : "white"} strokeWidth={Number.isInteger(t.value) ? 2 : 1} />
          {Number.isInteger(t.value) && <text x={t.label[0]} y={t.label[1] + 3} textAnchor="middle" fill="white" fontSize="8">{t.value}</text>}
        </g>)}
        <g ref={boostNeedle} transform={`rotate(${boostAngle(0)} 50 47)`}><path d="M46 45.8 83 47 46 48.2Z" fill="white" /></g>
        <circle cx="50" cy="47" r="3" fill="var(--pick)" />
        </g>
        <path d={`${dialArc(91, dialStart, dialStart + dialSweep)} L110 110 Z`} fill="#15252c" fillOpacity=".08" />
        <path d={dialArc(96, dialStart, dialStart + dialSweep)} fill="none" stroke="white" strokeOpacity=".2" strokeWidth="5" />
        <path d={dialArc(96, rpmAngle(redline, end), rpmAngle(end, end))} fill="none" stroke="#ef3154" strokeWidth="7" />
        {ticksTo(end).map(t => <g key={t.i}>
          <line x1={t.inner[0]} y1={t.inner[1]} x2={t.outer[0]} y2={t.outer[1]} stroke={t.i * 200 >= redline ? "#ff4164" : "white"} strokeOpacity={t.i % 5 === 0 ? 1 : .65} strokeWidth={t.i % 5 === 0 ? 3 : 1.5} />
          {t.i % 5 === 0 && <text x={t.label[0]} y={t.label[1] + 4} textAnchor="middle" fill="white" fontSize="11">{t.i / 5}</text>}
        </g>)}
        <g ref={needle} transform={`rotate(${rpmAngle(950, end)} 110 110)`}><path d="M124 108 195 110 124 112Z" fill="white" /></g>
        <text x="110" y="87" textAnchor="middle" fill="white" opacity=".85" fontSize="10">rpm x1000</text>
        <circle cx="110" cy="110" r="18" fill="var(--night)" fillOpacity=".5" stroke="var(--pick)" strokeWidth="2" />
        <text ref={gear} x="108" y="110" textAnchor="middle" dominantBaseline="central" fill="var(--pick)" fontSize="25" fontStyle="italic">1</text>
        {/* Beside the dial, and only while the high beam is on. */}
        <path ref={highBeam} d={HIGH_BEAM} visibility="hidden" transform="translate(2 178)" fill="none" stroke="#6db1ff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {aids && <><AidLamp ref={abs} name="ABS" x={100} /><AidLamp ref={stability} name="ESC" x={131} /></>}
        <text x="196" y="140" textAnchor="end" fill="white" fontSize="12" fontStyle="italic">km/h</text>
        <text ref={speed} x="196" y="192" textAnchor="end" fill="white" fontSize="61" fontWeight="300" fontStyle="italic" letterSpacing="-3" textLength="106" lengthAdjust="spacingAndGlyphs">000</text>
      </svg>
    </div>
  </>;
}

const SIGNALS = {
  good: { Icon: Wifi, label: "Connection: good" }, slow: { Icon: WifiHigh, label: "Connection: slow" },
  poor: { Icon: WifiLow, label: "Connection: very slow" }, lost: { Icon: WifiOff, label: "Connection: lost" },
};

/** How well the room is reached. Nothing when driving alone. */
function Signal() {
  const status = useRoomStore(room => room.status), pingMs = useRoomStore(room => room.pingMs);
  const signal = status === "reconnecting" ? "lost" : status !== "joined" || pingMs === null ? null : pingMs < 150 ? "good" : pingMs < 300 ? "slow" : "poor";
  if (!signal) return null;
  const { Icon, label } = SIGNALS[signal];
  return <p className={styles.signal} data-signal={signal}><Icon size={12} strokeWidth={3} role="img" aria-label={label} />{signal !== "lost" && <span>{pingMs}ms</span>}</p>;
}

function LookBackButton({ style }: { style?: CSSProperties }) {
  const release = () => { drivingInput.lookBackButton = false; };
  useEffect(() => () => { drivingInput.lookBackButton = false; }, []);
  return <button
    type="button"
    className={`${styles.pause} ${styles.lookBack}`}
    style={style}
    aria-label="Hold to look back"
    aria-keyshortcuts="B"
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      drivingInput.lookBackButton = true;
    }}
    onPointerUp={release}
    onPointerCancel={release}
    onLostPointerCapture={release}
    onBlur={release}
    onKeyDown={event => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      if (!event.repeat) drivingInput.lookBackButton = true;
    }}
    onKeyUp={event => {
      if (event.key === " " || event.key === "Enter") release();
    }}
  ><Undo2 size={20} aria-hidden="true" /></button>;
}

function CameraButton({ style }: { style?: CSSProperties }) {
  const { mode, step } = useCameraStore();
  return <button type="button" className={`${styles.pause} ${styles.camera}`} style={style} aria-label={`Camera: ${cameraOf(mode).name}. Switch camera`} onClick={() => step(1)}><SwitchCamera size={20} aria-hidden="true" /></button>;
}

export function SimpleGameHUD() {
  const paused = useGameStore(state => state.paused), loading = useGameStore(state => state.loading);
  const manual = useShiftsByHand();
  const touchLayout = useTouchLayout(), touch = useTouch();
  const dress = (id: Control) => ({ style: touch ? placeOf(id, touchLayout) : undefined });
  const audioStatus = useAudioStore(state => state.status);
  const raceOn = useRaceStore(othersRace), race = useRaceStore(viewOf);
  const badge = useRoomStore(room => roomBadge(room, raceOn));
  const news = useRoomStore(roomNews);
  const showFps = useGraphicsStore(state => state.settings.showFps);
  const bustScene = useChaseStore(state => state.scene !== null);
  useEffect(() => {
    if (paused) clearDrivingInput();
    // However the game went on, pause opens at its buttons the next time.
    else closeScreens();
  }, [paused]);
  if (bustScene) return <div className={styles.hud}><ChaseHud /></div>;
  return <div className={styles.hud} data-race={race ?? undefined} data-manual={manual || undefined} data-placed={(touch && touchLayout.layout !== null) || undefined}>
    {!paused && <>
      <RacingTelemetry dress={dress} />
      <TollNotice />
      <SamanNotice />
      <CameraNotice />
      {/* Pause comes last and so lies over the others: wherever they are put, it can be pressed. */}
      <TouchPads manual={manual} dress={dress} />
      <LookBackButton {...dress("lookBack")} />
      <CameraButton {...dress("camera")} />
      <RadioButton className={`${styles.pause} ${styles.radio}`} {...dress("radio")} />
      <button className={styles.pause} onClick={() => useGameStore.getState().setPaused(true)} aria-label="Pause" title="Pause (Esc)"><Pause size={20} /></button>
      <Signal />
      <div className={styles.corner}>
        {badge && <p className={styles.room}><Users size={14} aria-hidden="true" /> {badge}</p>}
        {showFps && <FpsCounter />}
        {audioStatus === "locked" && <button className={styles.enableSound} onClick={() => { useAudioStore.setState({ muted: false }); window.dispatchEvent(new Event("genting-enable-audio")); }}><Volume2 size={14} /> Enable sound</button>}
        <EmoteButton />
      </div>
      <RadioDial />
      <RoomEmotes />
      <RaceHud />
      <PackHud />
      <HuntHud />
      <TandemHud />
      <ChaseHud />
      <CrashSign />
      <MapCredits className={styles.mapCredits} restClass={styles.mapCreditsRest} />
    </>}
    {/* The menu hides this one from screen readers and has its own. */}
    <p className="sr-only" role="status">{news}</p>
    {paused && <MenuScreens root={loading ? null : <PauseMenu />} />}
  </div>;
}
