/** "blocked": the browser wants a press before it plays anything. */
export type Signal = "off" | "tuning" | "on" | "lost" | "blocked";
type Player = Pick<HTMLAudioElement, "src" | "volume" | "paused" | "ended" | "play" | "pause" | "load" | "removeAttribute"> & { addEventListener(type: string, run: () => void): void };
type Parts = { audio: Player; tell: (signal: Signal) => void; after: (ms: number, run: () => void) => () => void };

/** Turning past a station loads nothing. */
const SETTLE_MS = 400;
const NO_ANSWER_MS = 15_000;
const LOOK_AGAIN_MS = [3000, 10_000, 30_000];

/** Plays one live stream at a time and looks for it again when it is lost. */
export function createTuner({ audio, tell, after }: Parts) {
  let url: string | null = null, signal: Signal = "off", losses = 0, playing = false, settling = false;
  let cancel = () => {};
  const wait = (ms: number, run: () => void) => { cancel(); cancel = after(ms, run); };
  const now = (next: Signal) => { if (signal !== next) tell(signal = next); };

  function letGo() {
    if (!playing) return;
    playing = false;
    audio.pause();
    // Without this a live stream goes on downloading.
    audio.removeAttribute("src");
    audio.load();
  }
  function lost() {
    letGo();
    now("lost");
    wait(LOOK_AGAIN_MS[Math.min(losses++, LOOK_AGAIN_MS.length - 1)], play);
  }
  function play() {
    if (!url) return;
    settling = false;
    const mine = url;
    playing = true;
    audio.src = url;
    now("tuning");
    wait(NO_ANSWER_MS, lost);
    audio.play().catch((error: unknown) => {
      if (url !== mine || !playing) return;
      const { name } = error as { name?: string };
      if (name === "AbortError") return;
      if (name !== "NotAllowedError") return lost();
      block();
    });
  }
  function block() {
    cancel();
    letGo();
    now("blocked");
  }

  // They also come from a stream that has been let go.
  const whilePlaying = (run: () => void) => () => { if (url && playing) run(); };
  audio.addEventListener("playing", whilePlaying(() => { cancel(); losses = 0; now("on"); }));
  audio.addEventListener("waiting", whilePlaying(() => { now("tuning"); wait(NO_ANSWER_MS, lost); }));
  audio.addEventListener("error", whilePlaying(lost));
  audio.addEventListener("ended", whilePlaying(lost));
  // Headphones pulled out, a media key or a phone call. Word of a pause of our own comes when the next station already plays.
  audio.addEventListener("pause", whilePlaying(() => { if (audio.paused && !audio.ended) block(); }));

  return {
    tune(next: string | null) {
      if (next === url) return;
      url = next;
      losses = 0;
      settling = false;
      cancel();
      letGo();
      if (!url) return now("off");
      now("tuning");
      settling = true;
      wait(SETTLE_MS, play);
    },
    /** To be called while a press is being handled. After a tap there is no turning to wait for, and an iPhone plays only within it. */
    press(tapped = false) { if (signal === "blocked" || (tapped && settling)) play(); },
    volume(value: number) { audio.volume = Math.max(0, Math.min(1, value)); },
  };
}
