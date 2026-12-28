/** Metres after the line, chosen on straighter road and under no roof. Numbers only, so that the room server does not bundle the road. */
const METRES = [390, 640, 1141, 1581, 1801, 2241, 2652, 3072, 3512, 3872, 4243, 4673, 5133, 5433, 5784, 6244, 6764, 7105, 7515, 7845, 8255, 8596, 9146, 9546, 9906];
/** Where the road has two lanes, or the third only begins. */
const NARROW: readonly number[] = [3512, 5133, 5433, 9146];
const WIDE_ROW = [-4, -1.35, 1.35, 4], NARROW_ROW = [-2.6, 0, 2.6];

/** `across`: metres to the driver's left of the middle, one for each pack. */
export const PACK_ROWS: readonly { metres: number; across: readonly number[] }[] = METRES.map(metres => ({ metres, across: NARROW.includes(metres) ? NARROW_ROW : WIDE_ROW }));
