/** Live radio, played straight from the broadcasters. Checked on 27 December 2026. */
const rtm = (mount: string) => `https://playerservices.streamtheworld.com/api/livestream-redirect/${mount}.aac`;
const revma = (mount: string) => `https://stream.rcs.revma.com/${mount}`;

export type StationId = "era" | "sinar" | "hot" | "hitz" | "fly" | "mix" | "my" | "raaga" | "nasional" | "pahang" | "traxx" | "klasik" | "kl" | "ai" | "minnal" | "asyik";
/** Its logo is `public/radio/<id>.webp` in white and `<id>-color.webp` as it is, which needs a white ground if it is `dark`. `short` stands there until that has loaded, where there is no place for more than eight letters. */
export type Station = { id: StationId; name: string; short: string; plays: string; stream: string; dark?: true };

export const STATIONS: readonly Station[] = [
  // Astro and Media Prima. They allow their sound only in their own players, so take one out here if its station asks.
  { id: "era", name: "Era", short: "Era", plays: "Malay hits", stream: revma("gs7xxfmbv4uvv") },
  { id: "sinar", name: "Sinar", short: "Sinar", plays: "Malay hits of every age", stream: revma("azatk0tbv4uvv") },
  { id: "hot", name: "Hot FM", short: "Hot FM", plays: "Malay hits", stream: revma("drakdf8mtd3vv") },
  { id: "hitz", name: "Hitz", short: "Hitz", plays: "In English", stream: revma("488kt4sbv4uvv"), dark: true },
  { id: "fly", name: "Fly FM", short: "Fly FM", plays: "In English", stream: revma("q17aka9mtd3vv") },
  { id: "mix", name: "Mix", short: "Mix", plays: "In English", stream: revma("v5pq3htbv4uvv"), dark: true },
  { id: "my", name: "My", short: "My", plays: "In Chinese", stream: revma("hc3unrtbv4uvv") },
  { id: "raaga", name: "Raaga", short: "Raaga", plays: "In Tamil", stream: revma("1ut6qwtbv4uvv") },
  // Radio Televisyen Malaysia, the public broadcaster.
  { id: "nasional", name: "Nasional FM", short: "Nasional", plays: "Malay hits", stream: rtm("NASIONAL_FMAAC") },
  { id: "pahang", name: "Pahang FM", short: "Pahang", plays: "The state around you", stream: rtm("PAHANG_FMAAC") },
  { id: "traxx", name: "TraXX FM", short: "TraXX", plays: "In English", stream: rtm("TRAXX_FMAAC") },
  { id: "klasik", name: "Radio Klasik", short: "Klasik", plays: "Malay classics", stream: rtm("RADIO_KLASIKAAC"), dark: true },
  { id: "kl", name: "KL FM", short: "KL FM", plays: "From the capital", stream: rtm("KL_FMAAC"), dark: true },
  { id: "ai", name: "Ai FM", short: "Ai FM", plays: "In Chinese", stream: rtm("AI_FMAAC"), dark: true },
  { id: "minnal", name: "Minnal FM", short: "Minnal", plays: "In Tamil", stream: rtm("MINNAL_FMAAC"), dark: true },
  { id: "asyik", name: "Asyik FM", short: "Asyik", plays: "In Orang Asli languages", stream: rtm("ASYIK_FMAAC") },
];

export const stationOf = (id: StationId | null) => STATIONS.find(station => station.id === id) ?? null;
