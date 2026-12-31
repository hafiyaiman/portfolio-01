const DEGREE = Math.PI / 180, DAY = 86_400_000;
const LATITUDE = 3.42 * DEGREE, LONGITUDE = 101.79;
/** Heights of the sun in degrees between which night falls, and which bound the warm light. */
const NIGHTFALL = [3, -9], WARM = [-8, -1, 3, 14];

const ease = (value: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** `azimuth` counts from north by east. */
export type SunState = { height: number; azimuth: number; night: number; dusk: number;
  /** 1 before noon, 0 after it. */
  dawn: number };

/** The sun over Genting: its height and direction in degrees, how far night has come and how warm the light is, both 0 to 1. */
export function sunAt(now: number): SunState {
  // The short formula of the Astronomical Almanac. It is good to a hundredth of a degree.
  const days = now / DAY - 10957.5, mean = (280.46 + 0.9856474 * days) * DEGREE, anomaly = (357.528 + 0.9856003 * days) * DEGREE;
  const longitude = mean + (1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * DEGREE, tilt = 23.439 * DEGREE;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(longitude)), ascension = Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude));
  const hour = (280.46062 + 360.98564737 * days + LONGITUDE) * DEGREE - ascension;
  const height = Math.asin(Math.sin(LATITUDE) * Math.sin(declination) + Math.cos(LATITUDE) * Math.cos(declination) * Math.cos(hour)) / DEGREE;
  const azimuth = Math.atan2(-Math.cos(declination) * Math.sin(hour), Math.sin(declination) * Math.cos(LATITUDE) - Math.cos(declination) * Math.cos(hour) * Math.sin(LATITUDE)) / DEGREE;
  return { height, azimuth: (azimuth + 360) % 360, night: ease(-height, -NIGHTFALL[0], -NIGHTFALL[1]), dusk: ease(height, WARM[0], WARM[1]) * (1 - ease(height, WARM[2], WARM[3])), dawn: azimuth > 0 ? 1 : 0 };
}
