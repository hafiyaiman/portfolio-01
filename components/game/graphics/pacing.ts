import { LEVELS, type FrameLimit, type Level } from "./quality";

// Longer gaps are hidden tabs, pauses or loading, not rendering speed.
const GAP_MS = 250;
const JITTER_MS = 1;
const FIRST_STEP = 1 / 60;

/** The frame time to aim for. No machine can beat the display's own refresh, but
 * anything beyond 30 FPS is a stalled measurement rather than a display. */
export function targetFrameMs(limit: FrameLimit, refreshMs = 0): number {
  const wanted = typeof limit === "number" && limit < 60 ? 1000 / limit : 1000 / 60;
  return Math.max(wanted, Math.min(refreshMs, 1000 / 30));
}

/** Phones refresh up to 120 times a second. Drawing that often heats a slow one until it runs slower than 60. */
export const limitOnPhone = (limit: FrameLimit, slowPhone: boolean): FrameLimit => slowPhone && limit === "display" ? 60 : limit;

/** Measures the display's refresh interval from callbacks that had no scene to
 * draw: while loading, and again during each pause. */
export class RefreshEstimate {
  /** Zero until measured. */
  ms = 0;
  private last: number | null = null;
  private gaps: number[] = [];
  private fastest = Infinity;

  tick(nowMs: number) {
    if (this.last !== null) this.gaps.push(nowMs - this.last);
    this.last = nowMs;
    if (this.gaps.length < 15) return;
    // The median skips single stalls; the fastest group skips a busy start.
    this.fastest = Math.min(this.fastest, this.gaps.sort((a, b) => a - b)[7]);
    this.ms = this.fastest;
    this.gaps = [];
  }

  /** Call instead of tick() when a scene was drawn since the last callback. */
  skip(nowMs: number) {
    this.last = nowMs;
  }

  /** Measures again. The old value stands until there is a new one. */
  restart() {
    this.last = null;
    this.gaps = [];
    this.fastest = Infinity;
  }
}

export class FrameLimiter {
  private readonly interval: number;
  private last = -Infinity;

  constructor(limit: FrameLimit) {
    this.interval = typeof limit === "number" ? 1000 / limit : 0;
  }

  shouldRender(nowMs: number): boolean {
    if (nowMs - this.last < this.interval - JITTER_MS) return false;
    this.last += this.interval;
    // Too far behind to keep the phase; catching up would render a burst.
    if (nowMs - this.last > this.interval) this.last = nowMs;
    return true;
  }
}

/** Turns callback times into the seconds React Three Fiber's advance() expects.
 * It subtracts its own elapsed time to get the delta, so continue from that. */
export class FrameClock {
  private last: number | null = null;

  next(nowMs: number, elapsedSeconds: number): number {
    const ms = this.last === null ? Infinity : nowMs - this.last;
    this.last = nowMs;
    return elapsedSeconds + (ms > GAP_MS ? FIRST_STEP : ms / 1000);
  }
}

/** Longest wait between browser callbacks since the last rendered frame. Time
 * between rendered frames would not do: a 60 limit on a 144 Hz display alternates
 * 14 and 21 ms however fast the machine is. */
export class LongestGap {
  private last: number | null = null;
  private longest = 0;

  tick(nowMs: number) {
    if (this.last !== null) this.longest = Math.max(this.longest, nowMs - this.last);
    this.last = nowMs;
  }

  /** Zero until there are two callbacks to compare. */
  take(): number {
    const { longest } = this;
    this.longest = 0;
    return longest;
  }
}

class FrameWindow {
  private readonly size: number;
  private frames: number[] = [];

  constructor(size: number) {
    this.size = size;
  }

  /** The 90th percentile when a window completes, otherwise null. */
  push(frameMs: number): number | null {
    if (frameMs > GAP_MS) {
      this.frames = [];
      return null;
    }
    this.frames.push(frameMs);
    if (this.frames.length < this.size) return null;
    const sorted = this.frames.sort((a, b) => a - b);
    this.frames = [];
    return sorted[Math.ceil(this.size * 0.9) - 1];
  }
}

export class AdaptiveResolution {
  targetMs: number;
  private readonly max: number;
  private readonly min: number;
  private readonly window = new FrameWindow(30);
  private fastWindows = 0;
  private current: number;

  constructor(max: number, targetMs: number) {
    this.max = max;
    this.min = max * 0.6;
    this.targetMs = targetMs;
    this.current = max;
  }

  get scale() {
    return this.current;
  }

  get atMinimum() {
    return this.current <= this.min;
  }

  push(frameMs: number): number {
    const p90 = this.window.push(frameMs);
    if (p90 === null) return this.current;
    this.fastWindows = p90 < this.targetMs * 1.05 ? this.fastWindows + 1 : 0;
    if (p90 > this.targetMs * 1.15) this.current = Math.max(this.min, this.current - 10);
    else if (this.fastWindows === 4) {
      this.fastWindows = 0;
      this.current = Math.min(this.max, this.current + 5);
    }
    return this.current;
  }
}

export class AutoQuality {
  targetMs: number;
  private readonly window = new FrameWindow(120);
  private index: number;
  private highest = LEVELS.length - 1;
  private slowWindows = 0;
  private fastWindows = 0;

  constructor(start: Level, targetMs: number) {
    this.index = LEVELS.indexOf(start);
    this.targetMs = targetMs;
  }

  push(frameMs: number, atMinimumScale: boolean): Level {
    const p90 = this.window.push(frameMs);
    if (p90 !== null) {
      this.slowWindows = p90 > this.targetMs * 1.2 && atMinimumScale ? this.slowWindows + 1 : 0;
      this.fastWindows = p90 < this.targetMs * 1.05 ? this.fastWindows + 1 : 0;
      if (this.slowWindows === 2) {
        this.slowWindows = 0;
        if (this.index > 0) this.highest = --this.index;
      } else if (this.fastWindows === 10) {
        this.fastWindows = 0;
        if (this.index < this.highest) this.index++;
      }
    }
    return LEVELS[this.index];
  }
}
