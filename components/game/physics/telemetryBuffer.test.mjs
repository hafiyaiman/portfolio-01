import test from "node:test";
import assert from "node:assert/strict";
import { TelemetryBuffer } from "./telemetryBuffer.ts";

test("several physics steps publish once with the newest values", () => {
  const b = new TelemetryBuffer(), out = [];
  b.write({ speed: 1, rpm: 900 });
  b.write({ speed: 2 });
  assert.equal(b.flush(t => out.push(t)), true);
  assert.deepEqual(out, [{ speed: 2, rpm: 900 }]);
});

test("nothing is published without a new step, or after clear", () => {
  const b = new TelemetryBuffer(), out = [];
  assert.equal(b.flush(t => out.push(t)), false);
  b.write({ speed: 5 });
  b.clear();
  assert.equal(b.flush(t => out.push(t)), false);
  assert.equal(out.length, 0);
});

test("a published step is not published again, and is not changed by later steps", () => {
  const b = new TelemetryBuffer(), out = [];
  b.write({ speed: 1, score: 10 });
  b.flush(t => out.push(t));
  assert.equal(b.flush(t => out.push(t)), false);
  b.write({ speed: 2 });
  b.flush(t => out.push(t));
  assert.deepEqual(out, [{ speed: 1, score: 10 }, { speed: 2 }]);
});
