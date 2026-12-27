import { kabusAt, type Weather } from "./weather.ts";

/** Seconds in which kabus covers about two thirds of the way to the new weather. */
const SLOW = 25;
/** The longest step of one frame, so that coming back to the page is no jump. */
const LONGEST = 0.25;
/** Heights of Genting Sempah and the Papan Suhu. */
const FOOT = -593, TOP = 429;

/** What the air shows now. It follows the weather slowly. */
export class Scene {
  private foot = 0;
  private top = 0;
  private begun = false;

  follow(weather: Weather, now: number, seconds: number) {
    const share = this.begun ? 1 - Math.exp(-Math.min(seconds, LONGEST) / SLOW) : 1;
    this.begun = true;
    this.foot += (kabusAt(weather, now, FOOT) - this.foot) * share;
    this.top += (kabusAt(weather, now, TOP) - this.top) * share;
  }

  kabusAt(height: number) {
    return this.foot + (this.top - this.foot) * Math.min(1, Math.max(0, (height - FOOT) / (TOP - FOOT)));
  }
}
