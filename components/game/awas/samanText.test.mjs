import test from 'node:test';
import assert from 'node:assert/strict';
import { TOLL } from '../environment/toll.ts';
import { climbFrame } from '../environment/climb.ts';
import { degrees, fileName, newSerial, onEarth, samanLines, shareText } from './samanText.ts';

const saman = { id: 1, kmh: 172.9, at: Date.UTC(2027, 0, 1, 16, 14, 19), x: 0, z: 0, metres: 7672, serial: 'PR0004321', car: 'Perodua Myvi', plate: 'WXY 1234' };

test('the strip reads like that of a real camera', () => {
  const [when, where, speed] = samanLines(saman);
  assert.match(when, /^02\/01\/2027 {2}00:14:19 {2}3° 24' \d+\.\d\d" N 101° 47' \d+\.\d\d" E$/, 'the clock of Malaysia, and the place on the real map');
  assert.equal(where, 'GOHTONG JAYA, JLN GENTING HIGHLANDS KM 7.7');
  assert.equal(speed, '172 KM/H   HAD LAJU : 60 KM/H   PR0004321');
});

test('a place of the game is that place on the map', () => {
  const { x, z } = climbFrame(TOLL.distance).point, { lat, lon } = onEarth(x, z);
  assert.ok(Math.hypot(lat - TOLL.lat, lon - TOLL.lon) * 111_000 < 40, `${lat}, ${lon}`);
  assert.equal(degrees(5.9999999), `6° 0' 0.00"`, 'no 60 seconds');
});

test('the serial number is of the game, and the link leads to it', () => {
  assert.equal(newSerial(() => 0.0000123), 'PR0000123');
  assert.match(newSerial(), /^PR\d{7}$/);
  assert.match(shareText(saman), /172 km\/h.*https:\/\/www\.hafiyai\.link\/game$/);
  assert.equal(fileName(saman), 'saman-puncak-racing-PR0004321.jpg');
});
