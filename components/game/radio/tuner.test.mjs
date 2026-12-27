import test from 'node:test';
import assert from 'node:assert/strict';
import { createTuner } from './tuner.ts';

/** A pretend <audio>, and a clock that is moved by hand. */
function bench({ refuse = null } = {}) {
  const heard = [], audio = { src: '', volume: 1, paused: true, ended: false, handlers: {}, refuse, played: 0, stopped: 0,
    addEventListener(type, run) { this.handlers[type] = run; },
    removeAttribute() { this.src = ''; }, load() { this.stopped++; }, pause() { this.paused = true; },
    play() { this.played++; this.paused = false; return this.refuse ? Promise.reject(Object.assign(new Error('no'), { name: this.refuse })) : Promise.resolve(); } };
  let now = 0, timers = [];
  const tuner = createTuner({
    audio, tell: state => heard.push(state),
    after: (ms, run) => { const timer = { at: now + ms, run }; timers.push(timer); return () => { timers = timers.filter(other => other !== timer); }; },
  });
  const pass = ms => { now += ms; for (const timer of [...timers]) if (timer.at <= now && timers.includes(timer)) { timers = timers.filter(other => other !== timer); timer.run(); } };
  return { audio, tuner, heard, pass, last: () => heard.at(-1) };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('a station plays a moment after it is chosen, so that turning past others loads nothing', () => {
  const { audio, tuner, pass, last } = bench();
  tuner.tune('https://a'); pass(200);
  tuner.tune('https://b'); pass(200);
  assert.equal(audio.played, 0);
  assert.equal(last(), 'tuning');
  pass(300);
  assert.deepEqual([audio.src, audio.played], ['https://b', 1]);
  audio.handlers.playing();
  assert.equal(last(), 'on');
});

test('off lets go of the stream, so that nothing more is downloaded', () => {
  const { audio, tuner, pass, last } = bench();
  tuner.tune('https://a'); pass(500); audio.handlers.playing();
  tuner.tune(null);
  assert.deepEqual([audio.src, audio.stopped, last()], ['', 1, 'off']);
  audio.handlers.error();
  pass(60_000);
  assert.equal(audio.played, 1, 'and it does not come back by itself');
});

test('choosing the same station again changes nothing', () => {
  const { audio, tuner, pass } = bench();
  tuner.tune('https://a'); pass(500); audio.handlers.playing();
  tuner.tune('https://a'); pass(500);
  assert.equal(audio.played, 1);
});

test('a lost signal is looked for again, less and less often', () => {
  const { audio, tuner, pass, last } = bench();
  tuner.tune('https://a'); pass(500);
  audio.handlers.error();
  assert.equal(last(), 'lost');
  pass(3000); assert.equal(audio.played, 2);
  audio.handlers.error();
  pass(3000); assert.equal(audio.played, 2);
  pass(7000); assert.equal(audio.played, 3);
  audio.handlers.playing(); audio.handlers.error();
  pass(3000); assert.equal(audio.played, 4, 'starts from the beginning after it was heard');
});

test('a station that never answers counts as lost, and so does one that falls silent', () => {
  const { audio, tuner, pass, last } = bench();
  tuner.tune('https://a'); pass(500); pass(15_000);
  assert.equal(last(), 'lost');
  pass(3000); audio.handlers.playing();
  audio.handlers.waiting();
  assert.equal(last(), 'tuning');
  pass(15_000);
  assert.equal(last(), 'lost');
});

test('where the browser wants a press first, the next press starts it', async () => {
  const { audio, tuner, pass, last } = bench({ refuse: 'NotAllowedError' });
  tuner.tune('https://a'); pass(500); await settle();
  assert.equal(last(), 'blocked');
  audio.refuse = null;
  tuner.press(); audio.handlers.playing();
  assert.deepEqual([audio.played, last()], [2, 'on']);
  tuner.press();
  assert.equal(audio.played, 2, 'later presses do nothing');
});

test('a station tapped plays within the tap, as an iPhone wants it', () => {
  const { audio, tuner } = bench();
  tuner.tune('https://a'); tuner.press();
  assert.equal(audio.played, 0, 'a key may be one of many');
  tuner.press(true);
  assert.equal(audio.played, 1);
  tuner.press(true);
  assert.equal(audio.played, 1);
});

test('stopped by headphones or a media key, the next press brings it back', () => {
  const { audio, tuner, pass, last } = bench();
  tuner.tune('https://a'); pass(500); audio.handlers.playing();
  audio.paused = true; audio.handlers.pause();
  assert.equal(last(), 'blocked');
  tuner.press(); audio.handlers.playing();
  assert.equal(last(), 'on');
  tuner.tune('https://b'); tuner.press(true); audio.handlers.pause();
  assert.equal(last(), 'tuning', 'word of the old station that comes late is no pause');
});

test('the answer of a station that was left does not matter', async () => {
  const { tuner, pass, last } = bench({ refuse: "AbortError" });
  tuner.tune('https://a'); pass(500);
  tuner.tune(null); await settle();
  assert.equal(last(), 'off');
});
