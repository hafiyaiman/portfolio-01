import { ROUTE_INFO } from "../environment/gentingRoute.mjs";
import { SPEED_LIMIT } from "./awasRule.ts";

const EARTH = 6_371_000, DEGREE = Math.PI / 180;
/** A place of the game on the real map. +X is east and -Z is north, as import-genting-gpx.mjs made them. */
export function onEarth(x: number, z: number) {
  const { lat, lon } = ROUTE_INFO.origin;
  return { lat: lat - z / (DEGREE * EARTH), lon: lon + x / (DEGREE * EARTH * Math.cos(lat * DEGREE)) };
}

/** 3° 23' 41.27" */
export function degrees(value: number) {
  const hundredths = Math.round(Math.abs(value) * 360_000), seconds = hundredths % 6000, minutes = Math.floor(hundredths / 6000);
  return `${Math.floor(minutes / 60)}° ${minutes % 60}' ${(seconds / 100).toFixed(2)}"`;
}

const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kuala_Lumpur", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

export type Saman = {
  id: number; /** The top speed on the straight. */ kmh: number;
  /** The instant in the game, where the player may have chosen the time of day. */
  at: number; x: number; z: number; /** From Genting Sempah. */ metres: number;
  serial: string; car: string; plate: string;
};

/** Of the game, so it can be no number of a real summons. */
export const newSerial = (random = Math.random) => `PR${String(Math.floor(random() * 10_000_000)).padStart(7, "0")}`;

/** The three lines under the picture, as an AWAS camera prints them. */
export function samanLines({ kmh, at, x, z, metres, serial }: Saman): [string, string, string] {
  const { lat, lon } = onEarth(x, z), [day, time] = CLOCK.format(at).split(", ");
  return [
    `${day}  ${time}  ${degrees(lat)} ${lat < 0 ? "S" : "N"} ${degrees(lon)} ${lon < 0 ? "W" : "E"}`,
    `GOHTONG JAYA, JLN GENTING HIGHLANDS KM ${(metres / 1000).toFixed(1)}`,
    `${Math.floor(kmh)} KM/H   HAD LAJU : ${SPEED_LIMIT} KM/H   ${serial}`,
  ];
}

export const GAME_LINK = "hafiyai.link/game";
export const shareText = ({ kmh }: Saman) => `Kena saman AWAS di Genting: ${Math.floor(kmh)} km/h! Cuba lawan di https://www.${GAME_LINK}`;
export const fileName = ({ serial }: Saman) => `saman-puncak-racing-${serial}.jpg`;
