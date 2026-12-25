import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fetchBytes } from './fetchBytes.ts';

async function serve(handler, run) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}/`); }
  finally { server.closeAllConnections(); server.close(); }
}
const never = () => new AbortController().signal;

test('returns every byte of a slow download that keeps moving', () => serve((_, res) => {
  let sent = 0;
  const timer = setInterval(() => { res.write(Buffer.from([sent, sent])); if (++sent === 5) { clearInterval(timer); res.end(); } }, 60);
}, async url => {
  // 300 ms in total, longer than the 200 ms stall limit.
  assert.deepEqual([...new Uint8Array(await fetchBytes(url, never(), 200))], [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
}));

test('gives up when no data arrives, before or during the body', async () => {
  await serve(() => {}, url => assert.rejects(fetchBytes(url, never(), 80)));
  await serve((_, res) => { res.write('x'); }, url => assert.rejects(fetchBytes(url, never(), 80)));
});

test('rejects error responses and stops when aborted', async () => {
  await serve((_, res) => { res.statusCode = 404; res.end(); }, url => assert.rejects(fetchBytes(url, never(), 500), /404/));
  await serve(() => {}, async url => {
    const abort = new AbortController();
    const result = fetchBytes(url, abort.signal, 5000);
    abort.abort();
    await assert.rejects(result, { name: 'AbortError' });
  });
});
