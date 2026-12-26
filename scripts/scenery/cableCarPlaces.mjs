/** Where the cable cars differ from the map. `moved`: metres by which towers stand farther `along` the line or to its left (`aside`), clear of
 * the game's buildings and road, and their `least` height. `stations`: the height of their ropes and the metres of line inside them.
 * Numbers count from the lower end. */
export const PLACES = {
  'Awana Skyway': { moved: { 16: { aside: -7 }, 18: { along: -68 } }, stations: { 0: { rope: -133, clear: 45 }, 9: { rope: 261.5, clear: 40 }, 18: { rope: 462, clear: 14 } } },
  'Genting Skyway': { reversed: true, moved: { 13: { along: 90 }, 15: { along: -29 } }, stations: { 0: { clear: 20 }, 15: { rope: 456, clear: 14 } } },
};
