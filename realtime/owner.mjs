// The owner's commands for the global leaderboard:
//   node realtime/owner.mjs list
//   node realtime/owner.mjs block 4821            takes a player off the lists and refuses their later runs
//   node realtime/owner.mjs unblock 4821
//   node realtime/owner.mjs remove 4821 [time|drift]
// They show the full climb. ROUTE=half, sprint, descent or downhill shows another route, and removes a time or drift result from it.
// ROAD=wet shows the wet lists, and removes from them.
// The secret is read from OWNER_KEY in realtime/.owner.vars, which is never committed. SCORES_URL asks another server.
import { existsSync, readFileSync } from 'node:fs';

const [act = 'list', number, kind] = process.argv.slice(2);
const file = new URL('./.owner.vars', import.meta.url);
const owner = process.env.OWNER_KEY ?? (existsSync(file) ? /^OWNER_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1].trim() : undefined);
const fail = why => { console.error(why); process.exit(1); };
if (!owner) fail('There is no OWNER_KEY in realtime/.owner.vars.');
if (!['list', 'block', 'unblock', 'remove'].includes(act) || (act !== 'list' && !/^\d+$/.test(number ?? '')) || (kind && kind !== 'time' && kind !== 'drift'))
  fail('Use: list, block <number>, unblock <number> or remove <number> [time|drift]');

const url = process.env.SCORES_URL ?? 'https://genting-rooms.hafiyai00.workers.dev/scores', { protocol, hostname } = new URL(url);
if (protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(hostname)) fail(`${url} is not encrypted, and the OWNER_KEY would be sent there. Use https://. Nothing was sent.`);
const response = await fetch(url, { method: 'POST', body: JSON.stringify({ t: 'owner', owner, route: process.env.ROUTE ?? 'full', road: process.env.ROAD ?? 'dry', act, ...(act !== 'list' && { number: Number(number) }), ...(kind && { kind }) }) });
if (!response.ok) fail(response.status === 403 ? 'The server does not accept this OWNER_KEY.' : `The server answered ${response.status}: ${await response.text()}`);
const { done, time, drift, blocked } = await response.json();
if (!done) fail(`There is no player ${number}.`);
const show = (title, rows) => {
  console.log(`\n${title}`);
  if (rows.length) console.table(rows);
  else console.log('  nobody');
};
const clock = ms => `${Math.floor(ms / 60_000)}:${((Math.floor(ms / 100) % 600) / 10).toFixed(1).padStart(4, '0')}`;
show('Time attack', time.map(({ place, number, name, car, result }) => ({ place, number, name, car, time: clock(result) })));
show('Drift race', drift.map(({ place, number, name, car, result }) => ({ place, number, name, car, points: Math.round(result) })));
show('Blocked', blocked);
