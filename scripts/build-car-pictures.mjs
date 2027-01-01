// Draws the pictures of the cars and the body parts for the workshop from their own models. With `npm run dev` running:
//   node scripts/build-car-pictures.mjs [car or part, as in front-1 ...]
// CHROME names another browser, SITE another address.
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import sharp from 'sharp';
import { CATALOG, CATEGORIES, SETUPS } from '../components/game/garage/catalog.ts';

const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const site = process.env.SITE ?? 'http://localhost:3000';
const profile = await mkdtemp(join(tmpdir(), 'car-pictures-'));
for (const folder of ['cars', 'parts']) await mkdir(`public/img/game/${folder}`, { recursive: true });
// No wing is no picture.
const PARTS = CATEGORIES.flatMap(category => CATALOG[category].options.flatMap(({ name }, index) => name === 'None' ? [] : [`${category}-${index}`]));

async function until(what, test) {
  for (let i = 0; i < 200; i++, await sleep(200)) {
    const found = await test();
    if (found) return found;
  }
  throw new Error(`Waited 40 seconds for ${what}`);
}

const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--enable-unsafe-swiftshader', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const closed = new Promise(done => browser.once('exit', done));
try {
  const port = await until('the browser', () => readFile(join(profile, 'DevToolsActivePort'), 'utf8').then(text => text.split('\n')[0], () => null));
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(({ type }) => type === 'page');
  const socket = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map();
  await new Promise((open, fail) => { socket.onopen = open; socket.onerror = fail; });
  socket.onmessage = ({ data }) => {
    const { id, result, error } = JSON.parse(data), answer = waiting.get(id);
    waiting.delete(id);
    if (error) answer?.fail(new Error(error.message));
    else answer?.done(result);
  };
  let last = 0;
  const ask = (method, params = {}) => new Promise((done, fail) => {
    waiting.set(++last, { done, fail });
    socket.send(JSON.stringify({ id: last, method, params }));
  });
  await ask('Emulation.setDeviceMetricsOverride', { width: 960, height: 600, deviceScaleFactor: 1, mobile: false });
  await ask('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : [...Object.keys(SETUPS), ...PARTS]) {
    const part = PARTS.includes(name), query = `?${part ? 'part' : 'car'}=${name}`;
    await ask('Page.navigate', { url: `${site}/game/car-picture${query}` });
    await until(name, async () => (await ask('Runtime.evaluate', { expression: `location.search === '${query}' && 'shown' in document.documentElement.dataset` })).result.value);
    // A livery arrives after its car.
    await sleep(part ? 700 : 2500);
    const { data } = await ask('Page.captureScreenshot', { format: 'png' });
    const { data: cut, info } = await sharp(Buffer.from(data, 'base64')).trim({ background: '#0000', threshold: 8 }).png().toBuffer({ resolveWithObject: true });
    if (info.width > 958 || info.width < 200) throw new Error(`${name}: nothing whole in the picture (${info.width} x ${info.height})`);
    // A piece of the whole car, as for the open engine, would end in straight cuts.
    const soft = info.height > 590 && await sharp(Buffer.from(`<svg width="${info.width}" height="${info.height}"><defs><radialGradient id="g"><stop offset=".62" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`)).png().toBuffer();
    const whole = soft ? await sharp(cut).composite([{ input: soft, blend: 'dest-in' }]).png().toBuffer() : cut;
    await sharp(whole).resize({ width: 400, height: 200, fit: 'contain', position: part ? 'centre' : 'bottom', background: '#0000' }).webp({ quality: 84 }).toFile(`public/img/game/${part ? 'parts' : 'cars'}/${name}.webp`);
    console.log(name, info.width, info.height);
  }
  socket.close();
} finally {
  browser.kill();
  await closed;
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
