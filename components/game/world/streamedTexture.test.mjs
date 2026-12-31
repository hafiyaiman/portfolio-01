import test from "node:test";
import assert from "node:assert/strict";
import { Texture } from "three";
import { StreamedTexture } from "./streamedTexture.ts";

const flush = () => new Promise(resolve => setImmediate(resolve));
const image = () => ({ closed: false, close() { this.closed = true; } });

test("texture upgrades replace pixels, retain sampler settings and release the upgrade on eviction", async () => {
  const low = image(), high = image(), texture = new Texture(low);
  const stream = new StreamedTexture(texture, "/atlas", () => {}, async () => high);
  texture.anisotropy = 8;
  stream.update(true);
  await flush();
  assert.equal(texture.image, high);
  assert.equal(texture.anisotropy, 8);
  stream.update(false);
  assert.equal(texture.image, low);
  assert.equal(high.closed, true);
  assert.equal(low.closed, false);
});

test("a late result from a canceled request cannot overwrite a newer request", async () => {
  const low = image(), late = image(), high = image(), texture = new Texture(low);
  const requests = [];
  const stream = new StreamedTexture(texture, "/atlas", () => {}, (_, signal) =>
    new Promise(resolve => requests.push({ resolve, signal })));
  stream.update(true);
  stream.update(false);
  assert.equal(requests[0].signal.aborted, true);
  stream.update(true);
  requests[1].resolve(high);
  requests[0].resolve(late);
  await flush();
  assert.equal(texture.image, high);
  assert.equal(late.closed, true);
  stream.dispose();
  assert.equal(high.closed, true);
});
