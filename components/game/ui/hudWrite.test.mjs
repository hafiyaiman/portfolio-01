import test from 'node:test';
import assert from 'node:assert/strict';
import { hudInterval, writeAttribute, writeText } from './hudWrite.ts';

test('the page is only touched when something changed', () => {
  const calls = [], values = {};
  const node = { getAttribute: name => values[name] ?? null, setAttribute(name, value) { values[name] = value; calls.push(value); },
    get textContent() { return values.text ?? ''; }, set textContent(value) { values.text = value; calls.push(value); } };
  for (const value of ['1', '1', '2']) { writeText(node, value); writeAttribute(node, 'r', value); }
  assert.deepEqual(calls, ['1', '1', '2', '2']);
  writeText(null, 'x');
  writeAttribute(null, 'r', 'x');
});

test('light settings draw the dials 20 times a second', () => {
  assert.equal(hudInterval('low'), 50);
  for (const effects of ['medium', 'high']) assert.equal(hudInterval(effects), 0);
});
