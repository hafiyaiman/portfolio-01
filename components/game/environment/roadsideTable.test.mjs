import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH } from './climb.ts';
import { ROUTE_LENGTH } from './route.ts';
import { bandAt, TWO_WALLS } from './toll.ts';
import { DIVIDERS, drawnDivider, drawnEdge, drawnKerb, dividerAt, EDGES, edgeAt, HELD, INNER, innerAt, KERBS, kerbTypeAt, LAMPS, lampAt, OPENINGS, PAINTED, paintedAt, SLOPES, slopeAt } from './roadsideTable.ts';

const SIDED = [EDGES, KERBS, SLOPES, LAMPS];

test('every metre has one row of each kind, without overlap', () => {
  for (const [rows, from, to] of [[EDGES, 0, ROUTE_LENGTH], [KERBS, 0, ROUTE_LENGTH], [SLOPES, 0, ROUTE_LENGTH], [LAMPS, 0, ROUTE_LENGTH]]) for (const side of [1, -1]) {
    const own = rows.filter(r => r.side === side).sort((a, b) => a.from - b.from);
    assert.equal(own[0].from, from); assert.equal(own.at(-1).to, to);
    own.slice(1).forEach((r, i) => assert.equal(r.from, own[i].to));
  }
  assert.equal(DIVIDERS[0].from, 0); assert.equal(DIVIDERS.at(-1).to, CLIMB_LENGTH);
  DIVIDERS.slice(1).forEach((r, i) => assert.equal(r.from, DIVIDERS[i].to));
});
test('a type runs to the middle between two stops', () => {
  assert.equal(edgeAt((7099 + 7303) / 2 - 1, 1), 'verge'); assert.equal(edgeAt((7099 + 7303) / 2 + 1, 1), 'rail');
});
test('anchored concrete stands at the two real places only', () => {
  assert.deepEqual(SLOPES.filter(r => r.type === 'anchored').map(r => [r.side, r.from, r.to]), [[1, 2900, 3040], [-1, 20100, 20200]]);
});
test('stage 1 leaves the places of stage 2 as they are', () => {
  for (const [from, to] of HELD) for (let d = from + 1; d < to; d += 5) { assert.equal(drawnDivider(d), 'today'); assert.equal(drawnEdge(d, -1), 'today'); assert.notEqual(drawnEdge(d, 1), 'today'); }
  for (const d of [400, 1900, 2100, 9000, 10053, 11400, 11900, 12100, 12300]) assert.equal(drawnDivider(d), 'today');
});
test('the survey is in the table', () => {
  assert.equal(drawnDivider(7700), 'hedge'); assert.equal(drawnDivider(4200), 'hedge'); assert.equal(edgeAt(17500, 1), 'footway');
  assert.equal(innerAt(1200, 'up'), 'stone'); assert.equal(kerbTypeAt(17500, 1), 'yellow'); assert.equal(edgeAt(15250, 1), 'chevron');
  assert.equal(edgeAt(12552, 1), 'rail'); assert.equal(edgeAt(6060, -1), 'rail'); assert.equal(edgeAt(9528, -1), 'verge'); assert.equal(edgeAt(15350, 1), 'rail');
  assert.equal(drawnDivider(10557), 'concrete'); assert.equal(drawnDivider(11100), 'hedge'); assert.equal(innerAt(3800, 'up'), 'rail');
});
test('what is guessed is marked', () => {
  for (const r of SLOPES) if (!['bank', 'anchored'].includes(r.type)) assert.equal(r.assumed, true);
});

test('equal neighbours are one row, except across the start of the loop', () => {
  for (const rows of [...SIDED.flatMap(list => [1, -1].map(side => list.filter(r => r.side === side))), DIVIDERS]) {
    rows.forEach(r => assert.ok(r.to > r.from, `no length at ${r.from}`));
    rows.slice(1).forEach((r, i) => {
      if (r.from !== CLIMB_LENGTH) assert.ok(r.type !== rows[i].type || r.assumed !== rows[i].assumed, `two ${r.type} rows meet at ${r.from}`);
    });
  }
  for (const list of SIDED) for (const side of [1, -1]) assert.ok(list.some(r => r.side === side && r.from === CLIMB_LENGTH), 'the loop begins its own row');
});
test('a guessed stretch is not joined to a seen one', () => {
  const row = at => EDGES.find(r => r.side === 1 && r.from <= at && at < r.to);
  // 9307 verge* stands beside 9799 verge, which was seen.
  assert.deepEqual([row(9307).type, row(9307).assumed], ['verge', true]);
  assert.deepEqual([row(9799).type, row(9799).assumed], ['verge', undefined]);
  assert.equal(row(9307).to, row(9799).from);
});
test('an exact row cuts into the rows from stops', () => {
  const none = DIVIDERS.find(r => r.type === 'none');
  assert.deepEqual([none.from, none.to], [300, 500]);
  assert.equal(dividerAt(299), 'hedge'); assert.equal(dividerAt(500), 'concrete');
  assert.equal(dividerAt(11700), 'hedge'); assert.equal(dividerAt(12000), 'none'); assert.equal(dividerAt(CLIMB_LENGTH - 1), 'planter');
  assert.equal(edgeAt(15299, 1), 'chevron'); assert.equal(edgeAt(15441, 1), 'stone');
  assert.equal(edgeAt(14310, -1), 'stone'); assert.equal(edgeAt(14360, -1), 'rail');
  assert.equal(slopeAt(2000, 1), 'rock'); assert.equal(slopeAt(2000, -1), 'bank'); assert.equal(slopeAt(22300, -1), 'tall');
});
test('each way has its own inner edge where land lies between them', () => {
  assert.equal(innerAt(2500, 'down'), 'stone'); assert.equal(innerAt(3800, 'down'), 'stone'); assert.equal(innerAt(700, 'down'), 'stone');
  assert.equal(innerAt(1300, 'up'), 'concrete'); assert.equal(innerAt(5000, 'up'), dividerAt(5000));
  assert.equal(drawnDivider(3800, 'up'), 'rail'); assert.equal(drawnDivider(1200, 'up'), 'stone'); assert.equal(drawnDivider(900, 'up'), 'today');
  for (const r of INNER) assert.ok(r.to > r.from);
  assert.deepEqual(OPENINGS, [3357, 5796, 10300]);
});
test('the inner edges lie where land lies between the ways', () => {
  for (const { from, to, way } of INNER) for (let d = from + 5; d <= to - 5; d += 2) assert.ok(bandAt(d) > TWO_WALLS, `${way} ${from}-${to}: ${bandAt(d).toFixed(2)} m of land at ${d}`);
});
test('the loop has no divider', () => {
  for (const at of [CLIMB_LENGTH, 15000]) { assert.equal(dividerAt(at), 'none'); assert.equal(innerAt(at, 'up'), 'none'); assert.equal(drawnDivider(at), 'today'); }
});
test('the held side keeps its kerb as well', () => {
  assert.equal(drawnKerb(900, -1), 'today'); assert.equal(drawnKerb(900, 1), kerbTypeAt(900, 1)); assert.equal(drawnKerb(2000, -1), kerbTypeAt(2000, -1));
});
test('lamps are single where nothing divides the road, and guessed away from a recorded one', () => {
  for (const side of [1, -1]) {
    assert.equal(lampAt(400, side), 'single'); assert.equal(lampAt(1600, side), 'twin'); assert.equal(lampAt(12000, side), 'single'); assert.equal(lampAt(15000, side), 'single');
    const guessed = at => LAMPS.find(r => r.side === side && r.from <= at && at < r.to).assumed;
    assert.equal(guessed(1600), undefined);
    // No stop with a lamp within 100 m: U2.10 and U5.60 record none.
    assert.equal(guessed(2100), true); assert.equal(guessed(5600), true);
    // U1.60 at 1601 speaks for 100 m before it.
    assert.equal(guessed(1502), undefined); assert.equal(guessed(1500), true);
  }
});
test('a row names the stop it was seen at', () => {
  const source = (rows, at, side) => rows.find(r => r.side === side && r.from <= at && at < r.to).source;
  assert.equal(source(EDGES, 7303, 1), 'U7.30'); assert.equal(source(EDGES, 300, -1), 'D0.30'); assert.equal(source(EDGES, 96, -1), 'U0.10');
  // 357 is a point between two stops.
  assert.equal(source(EDGES, 357, 1), undefined);
});
test('what the survey saw at KM 0.6, 3.55, 8.0 and 9.8 is in the table', () => {
  const row = (rows, at, side) => { const { type, assumed, source } = rows.find(r => r.side === side && r.from <= at && at < r.to); return [type, assumed, source]; };
  // U0.60: concrete, yellow and black through the bend, which ends at about KM 0.7.
  for (const at of [610, 660, 740]) assert.equal(drawnDivider(at, 'up'), 'concrete');
  assert.equal(drawnDivider(760, 'up'), 'stone'); assert.equal(drawnDivider(700, 'down'), 'stone');
  // D3.55: a low kerb on the way down.
  assert.deepEqual(row(KERBS, 3558, -1), ['plain', undefined, 'D3.55']); assert.equal(kerbTypeAt(3300, -1), 'none'); assert.equal(kerbTypeAt(3798, -1), 'none');
  // U8.00: a planted strip and a yellow and black kerb as far as the two-tier wall goes; the hedge and the white kerb of U8.10 follow.
  const wall = SLOPES.find(r => r.side === 1 && r.type === 'tall');
  for (let at = wall.from + 2; at < wall.to; at += 4) assert.deepEqual([edgeAt(at, 1), kerbTypeAt(at, 1)], ['verge', 'yellow'], `${at}`);
  assert.deepEqual(row(EDGES, 8000, 1), ['verge', undefined, 'U8.00']);
  assert.deepEqual([edgeAt(7940, 1), edgeAt(8052, 1), kerbTypeAt(8052, 1)], ['stone', 'hedge', 'white']);
  // D9.80: a hedge at the stop, a rail at the bend ahead of who drives down.
  assert.deepEqual(row(EDGES, 9650, -1), ['rail', true, 'D9.80']); assert.equal(edgeAt(9590, -1), 'verge'); assert.equal(edgeAt(9800, -1), 'hedge');
});
test('only concrete is painted, and every end is a guess', () => {
  for (const { from, to, source, assumed } of PAINTED) {
    assert.ok(to > from && assumed && /^[UD]\d+\.\d\d$/.test(source), `${from}`);
    for (let at = from; at < to; at++) assert.equal(drawnDivider(at, 'up'), 'concrete', `${at}`);
  }
  for (const at of [660, 3600, 4800]) assert.ok(paintedAt(at));
  for (const at of [3559, 3660, 4600, 4851]) assert.ok(!paintedAt(at));
});
