export const EMOTES = {
  steady: { label: "Steady lah", color: "#81ead3" },
  fuyoh: { label: "Fuyoh, clean drift!", color: "#ffbe73" },
  understeer: { label: "Aduh, understeer!", color: "#ffa6ad" },
  pothole: { label: "Lubang, wei!", color: "#ffdc73" },
  tarik: { label: "Teh tarik pit stop", color: "#f0bf91" },
  toll: { label: "Toll dulu, boss", color: "#ffe398" },
  rain: { label: "Hujan lagi?!", color: "#a0d5ff" },
  fog: { label: "Kabus tebal, bro!", color: "#d3e2ec" },
  rematch: { label: "Jom rematch?", color: "#ccbbff" },
  finish: { label: "Sampai juga!", color: "#fbf2ce" },
} as const;

export type EmoteId = keyof typeof EMOTES;
export const EMOTE_IDS = Object.keys(EMOTES) as EmoteId[];
export const EMOTE_COOLDOWN_MS = 2600;
export const EMOTE_DISPLAY_MS = 2200;

export function isEmoteId(value: unknown): value is EmoteId {
  return typeof value === "string" && Object.hasOwn(EMOTES, value);
}

/** The wheel starts at twelve o'clock and runs clockwise. A resting stick picks nothing. */
export function emoteAtStick(x: number, y: number): EmoteId | null {
  if (Math.hypot(x, y) < 0.45) return null;
  const angle = Math.atan2(x, -y) / (Math.PI * 2);
  const count = EMOTE_IDS.length;
  return EMOTE_IDS[(Math.round(angle * count) + count) % count];
}
