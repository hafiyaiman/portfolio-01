"use client";

import { isHunting } from "../hunt/huntControl";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { carBody } from "../physics/carBody";
import { useGameStore } from "../stores/useGameStore";
import { frameStats } from "./frameStats";
import { AdaptiveResolution, AutoQuality, FrameClock, FrameLimiter, limitOnPhone, LongestGap, RefreshEstimate, targetFrameMs } from "./pacing";
import { isPlain } from "./plainShading";
import { PRESETS, resolveQuality, type Level } from "./quality";
import { Rehearsal } from "./rehearsal";
import { chosenOf, holdPicture, isPreparing, useGraphicsStore } from "./useGraphicsStore";

// Every change reallocates the drawing buffers.
const DPR_INTERVAL_MS = 500;
/** Whoever turns the settings through several levels wants only the last one built. */
const CHOICE_MS = 300;
// Outlives the canvas: after a Workshop visit everything is cached, so the car is
// back before there is an idle moment to measure the display again.
const refresh = new RefreshEstimate();

/** Renders the scene while driving and applies the live resolution. Mount inside
 * <Canvas>, outside Suspense. It drives only while frameloop is "never". */
export function FrameDriver({ driving }: { driving: boolean }) {
  const get = useThree((state) => state.get);
  const frameloop = useThree((state) => state.frameloop);
  const settings = useGraphicsStore((state) => state.settings);
  const renderScale = useGraphicsStore((state) => state.renderScale);
  const maxScale = useGraphicsStore((state) => resolveQuality(state.settings, state.autoLevel).resolutionScale);
  const slowPhone = useGraphicsStore((state) => isPlain(state.shown.quality)) && window.matchMedia("(pointer: coarse)").matches;
  const { preset, adaptiveResolution } = settings, frameLimit = limitOnPhone(settings.frameLimit, slowPhone);

  const limiter = useRef<FrameLimiter | null>(null);
  const auto = useRef<AutoQuality | null>(null);
  const adaptive = useRef<AdaptiveResolution | null>(null);
  const dprChangedAt = useRef(-Infinity);

  /** Returns how long to wait before the wanted resolution may be applied. */
  const applyDpr = useCallback(() => {
    const { viewport, setDpr } = get();
    const dpr = (useGraphicsStore.getState().renderScale / 100) * Math.min(window.devicePixelRatio, 2);
    if (viewport.dpr === dpr) return 0;
    const wait = dprChangedAt.current + DPR_INTERVAL_MS - performance.now();
    if (wait > 0) return wait;
    dprChangedAt.current = performance.now();
    setDpr(dpr);
    return 0;
  }, [get]);

  useEffect(() => {
    limiter.current = new FrameLimiter(frameLimit);
    // Not rebuilt when the maximum scale changes: Auto changes that itself, and
    // must remember which levels were too slow.
    auto.current = preset === "auto"
      ? new AutoQuality(useGraphicsStore.getState().autoLevel, targetFrameMs(frameLimit))
      : null;
  }, [preset, frameLimit, adaptiveResolution]);

  useEffect(() => {
    adaptive.current = adaptiveResolution ? new AdaptiveResolution(maxScale, targetFrameMs(frameLimit)) : null;
    useGraphicsStore.getState().setRenderScale(maxScale);
  }, [preset, frameLimit, adaptiveResolution, maxScale]);

  const loading = useGameStore(state => state.loading), preparing = useGraphicsStore(isPreparing), autoLevel = useGraphicsStore(state => state.autoLevel);
  // Behind the loading picture a change may come at once.
  useLayoutEffect(() => {
    if (loading) return;
    holdPicture(true);
    return () => holdPicture(false);
  }, [loading]);

  // What the player chose is built beside the present picture, in the drive and in the pause.
  useEffect(() => {
    if (!preparing) return;
    const { quality, auto: byAuto } = chosenOf(useGraphicsStore.getState()), rehearsal = new Rehearsal(quality, byAuto), start = performance.now() + CHOICE_MS;
    let request = requestAnimationFrame(function step(now) {
      const { gl, scene, camera } = get();
      if (now >= start && rehearsal.step(gl, scene, camera)) useGraphicsStore.getState().showChosen();
      else request = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(request);
  }, [preparing, settings, autoLevel, get]);

  useEffect(() => {
    if (!driving || frameloop !== "never") return;
    const clock = new FrameClock();
    const gaps = new LongestGap();
    let next: { level: Level; rehearsal: Rehearsal } | null = null;
    let request = requestAnimationFrame(tick);

    function tick(now: number) {
      request = requestAnimationFrame(tick);
      const state = get();
      // The canvas switches mode before React runs this effect's cleanup.
      if (state.frameloop !== "never") return;
      gaps.tick(now);
      if (!carBody.current) refresh.tick(now);
      if (!limiter.current?.shouldRender(now)) return;
      // Resizing clears the canvas, so only do it when a frame follows at once.
      applyDpr();
      frameStats.now = now;
      state.advance(clock.next(now, state.clock.elapsedTime));
      frameStats.rendered++;
      judge(gaps.take());
    }

    function judge(frameMs: number) {
      // Loading is slow at every level; judging it would rule out good ones.
      if (frameMs === 0 || !carBody.current || useGameStore.getState().loading) return;
      const store = useGraphicsStore.getState();
      // These frames say nothing about the level that was chosen.
      if (isPreparing(store)) { next = null; return; }
      const resolution = adaptive.current;
      const targetMs = targetFrameMs(frameLimit, refresh.ms);
      if (resolution) resolution.targetMs = targetMs;
      if (auto.current) auto.current.targetMs = targetMs;
      if (resolution) {
        const before = resolution.scale;
        const scale = resolution.push(frameMs);
        if (scale !== before) store.setRenderScale(scale);
      }
      // The mirror of a hunt is slow only for a while, and a level that was given up does not come back.
      const level = isHunting() ? null : auto.current?.push(frameMs, resolution?.atMinimum ?? true);
      if (!level || level === store.autoLevel) next = null;
      // Its shaders are built beside the drive first. Drawing with it at once would stop the picture until the last one is there.
      else if (next?.level !== level) next = { level, rehearsal: new Rehearsal(PRESETS[level], true) };
      const { gl, scene, camera } = get();
      if (next?.rehearsal.step(gl, scene, camera)) store.setAutoLevel(next.level);
    }

    return () => cancelAnimationFrame(request);
  }, [driving, frameloop, frameLimit, get, applyDpr]);

  // A pause is a chance to notice a battery saver or another display.
  useEffect(() => {
    if (frameloop !== "demand") return;
    refresh.restart();
    const { render } = get().gl.info;
    let drawn = render.frame;
    let idle = 0;
    let request = requestAnimationFrame(function measure(now) {
      // A paused canvas still redraws while the road loads or settings change.
      if (render.frame === drawn) {
        refresh.tick(now);
        idle++;
      } else refresh.skip(now);
      drawn = render.frame;
      if (idle < 40) request = requestAnimationFrame(measure);
    });
    return () => cancelAnimationFrame(request);
  }, [frameloop, get]);

  // Paused: nothing redraws unless asked. While hidden, wait for the next mode.
  useEffect(() => {
    if (frameloop === "never") return;
    let timer = 0;
    const apply = () => {
      const wait = applyDpr();
      if (wait > 0) timer = window.setTimeout(apply, wait);
    };
    apply();
    get().invalidate();
    return () => window.clearTimeout(timer);
  }, [frameloop, settings, renderScale, get, applyDpr]);

  return null;
}
