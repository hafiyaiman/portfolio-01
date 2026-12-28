import assert from "node:assert/strict";
import test from "node:test";
import { Vector3 } from "three";

// The menu loads track.ts too. Walking both edges of the road there froze the first screen for seconds on a phone.
test("loading the track leaves the edges of the road for when they are needed", async () => {
  const { lerp } = Vector3.prototype;
  let steps = 0;
  Vector3.prototype.lerp = function (...to) { steps++; return lerp.apply(this, to); };
  try {
    const track = await import("./track.ts");
    assert.equal(steps, 0, "nothing is walked while loading");
    const posts = track.guardRailPostPositions();
    assert.ok(steps > 0 && posts.length > 0, "the posts are worked out when asked for");
    const after = steps;
    assert.equal(track.guardRailPostPositions(), posts, "and only once");
    assert.equal(steps, after);
  } finally { Vector3.prototype.lerp = lerp; }
});
