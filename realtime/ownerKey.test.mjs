import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

/** Runs a script with an owner key, and tells how it ended. */
const run = (script, args, env) => new Promise(resolve => {
  const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', fileURLToPath(new URL(script, import.meta.url)), ...args], { env: { ...process.env, OWNER_KEY: 'a-test-key', ...env } });
  let said = '';
  child.stderr.on('data', data => { said += data; });
  child.on('close', code => resolve({ code, said }));
});

test('the owner key goes to another computer encrypted only', async t => {
  let asked = 0;
  // 127.0.0.2 is this computer too, but no name that the scripts take for it.
  const server = createServer((_, response) => { asked++; response.writeHead(403).end(); }).listen(0, '0.0.0.0');
  t.after(() => server.close());
  await new Promise(resolve => server.on('listening', resolve));
  const { port } = server.address();
  for (const { code, said } of await Promise.all([run('smoke-scores.mjs', [`ws://127.0.0.2:${port}`]), run('owner.mjs', ['list'], { SCORES_URL: `http://127.0.0.2:${port}/scores` })])) {
    assert.equal(code, 1);
    assert.match(said, /not encrypted/);
  }
  assert.equal(asked, 0, 'nothing was sent');
  assert.match((await run('owner.mjs', ['list'], { SCORES_URL: `http://localhost:${port}/scores` })).said, /does not accept/);
  assert.equal(asked, 1, 'this computer may be asked without');
});
