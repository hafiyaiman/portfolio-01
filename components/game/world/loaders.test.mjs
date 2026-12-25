import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('only BytesLoader changes the response type of a shared loader', () => {
  const files = fs.readdirSync('components/game', { recursive: true }).filter(name => /\.tsx?$/.test(name));
  const users = files.filter(name => fs.readFileSync(`components/game/${name}`, 'utf8').includes('setResponseType'));
  assert.deepEqual(users.map(name => name.replaceAll('\\', '/')), ['world/BytesLoader.ts']);
});
