import test from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map();
globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
globalThis.sessionStorage = { getItem: () => null, setItem() {} };
globalThis.window = { location: { href: 'http://localhost:3000/game', hostname: 'localhost' } };
process.env.NEXT_PUBLIC_GENTING_ROOMS_URL = 'wss://rooms.test/';

const { ownKey } = await import('../multiplayer/connection.ts');
const { parseScoreRequest } = await import('../multiplayer/scoreMessages.ts');
const { useRoomStore } = await import('../multiplayer/useRoomStore.ts');
const { loadSpeeds, reportSpeed, useAwasBoard } = await import('./awasScores.ts');

test('a speed and the list of speeds are sent without class, setup or mode', async () => {
  const sent = [], reply = { speeds: { rows: [], own: null, of: 0 }, shown: true }, news = { counted: true, global: { place: 1, best: 142.3, improved: true }, room: null };
  globalThis.fetch = async (url, { body }) => { sent.push(JSON.parse(body)); return Response.json(sent.at(-1).t === 'awas' ? news : reply); };
  useRoomStore.setState({ name: 'Ali' });
  await reportSpeed({ id: 1, kmh: 142.3 }, 'civic');
  await loadSpeeds();
  assert.deepEqual(sent, [{ t: 'awas', key: ownKey(), name: 'Ali', car: 'civic', kmh: 142.3 }, { t: 'awas-list', key: ownKey() }]);
  for (const message of sent) assert.deepEqual(parseScoreRequest(JSON.stringify({ ...message, cls: 'S', setup: 'stock', mode: 'pro' })), message, 'and the server takes none');
  assert.deepEqual([useAwasBoard.getState().news, useAwasBoard.getState().reply], [news, reply]);
});
