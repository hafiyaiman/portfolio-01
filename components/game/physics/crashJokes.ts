import { create } from "zustand";

/** Told after an accident. In Malay, as a passenger would. */
export const JOKES = [
  "Slow sikit, bro!",
  "Ikut hati mati, ikut badan binasa.",
  "Biar lambat, asal selamat.",
  "Nak cepat ke mana? Resort tak lari.",
  "Brek tu bukan hiasan.",
  "Insurans cover tak ni?",
  "Mak pesan apa tadi? Bawa elok-elok.",
  "Kereta ada spare part, nyawa takde.",
  "Ini Genting, bukan Sepang.",
  "Divider tu tak salah apa-apa.",
];

/** The joke on the screen, or null while all is well. */
export const useCrash = create<{ joke: string | null; fell: boolean }>(() => ({ joke: null, fell: false }));
let last: string | null = null;

/** `random` is from 0 up to 1. */
export function nextJoke(told: string | null, random: number): string {
  const others = JOKES.filter(joke => joke !== told);
  return others[Math.floor(random * others.length)];
}

/** After a fall through a divider: the way back without a joke. */
export function showFall(fell: boolean) {
  if (fell !== useCrash.getState().fell) useCrash.setState({ fell });
}

export function showCrash(crashed: boolean) {
  if (crashed === (useCrash.getState().joke !== null)) return;
  if (crashed) last = nextJoke(last, Math.random());
  useCrash.setState({ joke: crashed ? last : null });
}
