import assert from "node:assert/strict";
import test from "node:test";

const kept = new Map();
globalThis.localStorage = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, String(value)), removeItem: key => void kept.delete(key) };

const { decodeTandem, encodeTandem } = await import("./tandemMessages.ts");
const { decodeState } = await import("../multiplayer/protocol.ts");
const { isOpen, nextUp, readTandem, withResult, writeTandem } = await import("./tandemSaves.ts");
const { TARGETS } = await import("./levels.ts");

test("a message comes back as it was sent, and is no car", () => {
  const sent = { to: 3, kind: "go", pair: 4000000000, run: 5, time: 4294967000, layout: 1 }, data = encodeTandem(sent);
  new DataView(data).setUint8(1, 2); // the server writes the sender
  assert.deepEqual(decodeTandem(data), { ...sent, from: 2 });
  assert.equal(decodeState(data), null);
  assert.equal(decodeTandem(new ArrayBuffer(48)), null);
  assert.equal(decodeTandem(new ArrayBuffer(12)), null);
});

test("beating a driver opens the next one, and only that one", () => {
  const none = readTandem();
  assert.equal(nextUp(none), "beginner");
  assert.ok(!isOpen(none, "street"));
  const missed = withResult(none, "beginner", TARGETS.beginner - 1, TARGETS.beginner);
  assert.ok(!missed.beat && missed.newBest && missed.opened === null && !isOpen(missed.saves, "street"));
  const won = withResult(none, "beginner", TARGETS.beginner, TARGETS.beginner);
  assert.ok(won.beat && won.opened === "street" && !isOpen(won.saves, "pro"));
  const again = withResult(won.saves, "beginner", 10, TARGETS.beginner);
  assert.ok(!again.beat && !again.newBest && isOpen(again.saves, "street"), "a bad run later takes nothing away");
  writeTandem(won.saves);
  assert.deepEqual(readTandem(), won.saves);
});

test("kept nonsense is as if nothing was kept", () => {
  for (const bad of ["{", "null", "[]", '{"beaten":"pro","best":{"pro":"x"}}']) { kept.set("genting_tandem", bad); assert.deepEqual(readTandem(), { beaten: [], best: {} }); }
});
