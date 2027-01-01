import type { EmoteId } from "../multiplayer/emotes.ts";

/** Each slot contains the announcer line and the effects timed to that reaction. */
const TRACK = "/emotes/pit-crew-voiced.mp3";
const SLOT_SECONDS = 2.2, CUE_SECONDS = 2.12;
const LAST_ONSET_DELAY = 0.14;
const SLOTS: Record<EmoteId, number> = {
  steady: 0, fuyoh: 1, understeer: 2, pothole: 3, tarik: 4,
  toll: 5, rain: 6, fog: 7, rematch: 8, finish: 9,
};

const decoded = new WeakMap<AudioContext, Promise<AudioBuffer | undefined>>();

export function preloadEmoteCues(context: AudioContext) {
  let pending = decoded.get(context);
  if (!pending) {
    pending = fetch(TRACK).then(async response => {
      if (response.ok) return context.decodeAudioData(await response.arrayBuffer());
    }).catch(() => undefined);
    decoded.set(context, pending);
    void pending.then(buffer => { if (!buffer) decoded.delete(context); });
  }
  return pending;
}

export async function playEmoteCue(context: AudioContext, output: AudioNode, id: EmoteId, volume: number, pan: number) {
  if (context.state !== "running" || volume < 0.025) return;
  const triggered = context.currentTime;
  const buffer = await preloadEmoteCues(context);
  const now = context.currentTime, offset = SLOTS[id] * SLOT_SECONDS;
  // A cold download must not play an old reaction after its animation has moved on.
  if (!buffer || context.state !== "running" || now - triggered > LAST_ONSET_DELAY || offset + CUE_SECONDS > buffer.duration) return;

  const source = context.createBufferSource(), gain = context.createGain(), direction = context.createStereoPanner();
  source.buffer = buffer;
  gain.gain.value = 0.35 * volume;
  direction.pan.value = pan;
  source.connect(gain).connect(direction).connect(output);
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    direction.disconnect();
  };
  // Skipping the elapsed padding keeps play time aligned with the first animated pose.
  const elapsed = now - triggered;
  source.start(now, offset + elapsed, CUE_SECONDS - elapsed);
}
