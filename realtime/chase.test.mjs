import assert from "node:assert/strict";
import { test } from "node:test";
import { CHASE_FINISH, CHASE_MODES, CHASE_START, FIRST_UNIT, LAST_UNIT, POLICE_UNITS } from "../components/game/chase/chaseMessages.ts";
import { decodeUnits, encodeUnits } from "../components/game/chase/chasePackets.ts";
import { drivingOffset, hasWall, medianAt } from "../components/game/environment/toll.ts";
import { routeFrame } from "../components/game/environment/route.ts";
import { standAt } from "../components/game/hunt/huntRoad.ts";
import { touch } from "../components/game/packs/contactBox.ts";
import { Chase } from "./chase.ts";
import { carMass, CHASE_FLEET } from "./chaseFleet.ts";
import { isPatrol, moveUnits, stateBox, unitState } from "./chaseTraffic.ts";
import { boxIn } from "./chaseBoxIn.ts";
import { CARS } from "../components/game/garage/cars.ts";
import { DEFAULT_BUILD, SETUPS } from "../components/game/garage/catalog.ts";
import { encodeBuild } from "../components/game/garage/buildCode.ts";
import { decodeState, encodeState, newRoomCode, parseServerMessage, PROTOCOL } from "../components/game/multiplayer/protocol.ts";

function sample(slot, at, now, speed = 0, offset = 0, teleport = 1) {
  const lane = standAt(at, offset, 1, 0.57), { tangent } = routeFrame(at);
  return {
    slot, status: "driving", time: now % 2 ** 32, teleport, position: lane.point.toArray(), rotation: lane.rotation.toArray(),
    velocity: tangent.multiplyScalar(speed).toArray(), spin: [0, 0, 0], steer: 0, contacts: 15, rpm: 950,
    throttle: 0, rearOmega: 0, routeDistance: at, braking: false, reversing: false,
    handbrake: false, horn: false, highBeam: false, lightsOff: false, siren: 0,
  };
}

const seat = slot => ({ slot, token: "driver-" + slot, name: "Driver " + slot, build: "0" });
const room = (mode, size, readyOnGrid = true) => {
  const seats = Array.from({ length: size }, (_, slot) => seat(slot)), chase = new Chase(mode);
  const at = 1_000_000;
  for (const person of seats) chase.arrive(person, at);
  for (const person of seats) chase.ask({ t: "chase-ready", ready: true }, person, seats, at + 1);
  assert.ok(chase.ask({ t: "chase-start" }, seats[0], seats, at + 2));
  assert.equal(chase.state.phase, "countdown");
  assert.equal(chase.state.staging, true);
  if (!readyOnGrid) return { chase, seats, go: chase.state.go };
  const loaded = chase.state.go - 20_000;
  for (const driver of chase.state.entries) {
    assert.ok(chase.see(driver.token, sample(driver.slot, driver.grid, loaded), loaded));
    assert.ok(chase.ask({ t: "chase-grid", id: chase.state.id }, seats[driver.slot], seats, loaded));
  }
  chase.step(loaded);
  assert.equal(chase.state.staging, false);
  return { chase, seats, go: chase.state.go };
};

test("the referee uses the same dimensions as the driving catalog", () => {
  for (const [car, model] of Object.entries(CARS)) {
    const { mass, radius, cgHeight } = model.spec;
    assert.deepEqual(CHASE_FLEET[car], { middle: model.middle, floor: { half: model.floor.half }, spec: { mass, radius, cgHeight } });
    for (const setup of SETUPS[car]) assert.equal(carMass(car, setup), model.create({ ...DEFAULT_BUILD, car, setups: { ...DEFAULT_BUILD.setups, [car]: setup } }).spec.mass);
  }
});

test("the countdown waits for the grid and times out an incomplete lobby without a winner", () => {
  const { chase, seats, go } = room("wanted", 2, false);
  assert.ok(chase.ask({ t: "chase-grid", id: chase.state.id }, seats[0], seats, go - 10_000));
  chase.step(go - 10_000);
  assert.equal(chase.state.staging, true);
  assert.equal(chase.traffic(go - 10_000).length, 0);
  chase.step(go);
  assert.equal(chase.state.phase, "finished");
  assert.equal(chase.state.winner, "draw");
  assert.equal(chase.state.entries[1].outcome, "left");
});

test("the server rejects jumps, gives both drivers the same contact and awards the last survivor", () => {
  const { chase, seats, go } = room("wanted", 2);
  assert.equal(chase.see(seats[0].token, sample(0, CHASE_FINISH, go - 200), go - 200), false);
  for (const driver of chase.state.entries) assert.ok(chase.see(driver.token, sample(driver.slot, driver.grid, go - 100), go - 100));
  chase.step(go);
  const contactAt = CHASE_START - 4;
  assert.ok(chase.see(seats[0].token, sample(0, contactAt, go + 180, 0, -0.55), go + 180));
  assert.ok(chase.see(seats[1].token, sample(1, contactAt, go + 180, 0, 0.55), go + 180));
  chase.step(go + 200);
  const [a] = chase.takeImpacts(0), [b] = chase.takeImpacts(1);
  assert.ok(a && b);
  assert.equal(a.against, 1);
  assert.equal(b.against, 0);
  assert.ok(Math.abs(a.x + b.x) < 1e-6);
  assert.ok(Math.abs(a.z + b.z) < 1e-6);
  assert.ok(chase.ask({ t: "chase-forfeit", id: chase.state.id }, seats[1], seats, go + 220));
  chase.step(go + 250);
  assert.equal(chase.state.winner, 0);
  assert.equal(chase.state.phase, "finished");
});

test("AI closes in on a stopped driver, with traffic and police in the same bounded snapshot", () => {
  const { chase, seats, go } = room("wanted", 1);
  const driver = chase.state.entries[0], at = driver.grid;
  let caught = false, sawPolice = false;
  for (let now = go; now <= go + 32_000; now += 50) {
    assert.ok(chase.see(seats[0].token, sample(0, at, now), now));
    chase.step(now);
    if (now === go + 1000) {
      const packet = decodeUnits(encodeUnits(chase.traffic(now)));
      assert.ok(packet.length > 4);
      sawPolice = packet.some(unit => unit.slot === FIRST_UNIT && unit.siren === 2);
    }
    if (driver.outcome === "busted") { caught = true; break; }
  }
  assert.equal(sawPolice, true);
  assert.equal(caught, true);
  assert.equal(chase.state.winner, "police");
  const capture = chase.view(go + 32_000);
  assert.equal(capture.captureFinished, true);
  assert.equal(capture.drivers[0].capture.patrol.length, 2, "the real front and rear vehicles survive round cleanup for the roadside shot");
  assert.equal(chase.state.units.length, 0);
});

test("capture requires close patrols on both ends of the same lane", () => {
  const at = CHASE_START + 80, time = 0;
  const own = stateBox(sample(0, at, time), "axia");
  const guard = (id, delta, aside = 0) => ({ id, box: stateBox(sample(id, at + delta, time, 0, aside), "civic") });
  const front = guard(FIRST_UNIT, 5.3), rear = guard(FIRST_UNIT + 1, -5.3);
  assert.equal(boxIn(own, [rear]), null);
  assert.equal(boxIn(own, [front, guard(FIRST_UNIT + 2, 7)]), null);
  assert.equal(boxIn(own, [rear, guard(FIRST_UNIT + 2, 5.3, 3.4)]), null);
  assert.equal(boxIn(own, [rear, guard(FIRST_UNIT + 2, 12)]), null);
  assert.deepEqual(boxIn(own, [rear, front]), [front, rear]);
});

test("a patrol convoy closes on a slowing runner without piling up on the bend", () => {
  const now = 1_000_000, start = CHASE_START + 150;
  const units = Array.from({ length: 5 }, (_, index) => {
    const at = start - 15 - index * 11;
    return {
      slot: FIRST_UNIT + index, at, side: drivingOffset(at, 1), way: 1, pace: 17 + index * 2,
      lateral: 0, target: 0, last: start, seen: now, tactic: "pursue", change: now,
      jump: 1, lane: index % 2, brake: false, disabled: 0,
    };
  });
  let at = start, gap = Infinity, alternated = false, braking = false;
  for (let tick = 0; tick < 240; tick++) {
    const time = now + tick * 50, speed = Math.max(0, 13 - Math.max(0, tick - 65) * 0.2);
    at += speed * 0.05;
    const runner = { slot: 0, at, aside: drivingOffset(at, 1), way: 1, speed, level: 5,
      box: stateBox(sample(0, at, time, speed), "axia") };
    moveUnits(units, [runner], [runner], [], time, 0.05);
    const patrol = units.filter(unit => isPatrol(unit.slot));
    const boxes = patrol.map(unit => stateBox(unitState(unit, time), "civic"));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++)
        assert.ok(!touch(boxes[i], boxes[j]), `patrols ${patrol[i].slot} and ${patrol[j].slot} overlapped at tick ${tick}`);
    }
    const following = patrol.filter(unit => unit.at <= at);
    if (speed === 0) gap = Math.min(gap, ...following.map(unit => at - unit.at));
    alternated ||= following.some(unit => Math.abs(unit.side - runner.aside) > 1.1);
    braking ||= following.some(unit => unit.brake);
  }
  assert.ok(gap >= 4 && gap < 13, `the lead car held capture range at ${gap.toFixed(1)} m`);
  assert.ok(alternated, "backup units spread out laterally");
  assert.ok(braking, "the patrol brakes as the runner slows");
});

test("patrols use a divider opening to pursue a wrong-way runner on their carriageway", () => {
  const now = 1_000_000, location = 8864;
  const patrol = { slot: FIRST_UNIT, at: location, side: drivingOffset(location, 1), way: 1, pace: 10,
    lateral: 0, target: 0, last: location, seen: now, tactic: "pursue", change: now,
    jump: 1, lane: 0, brake: false, disabled: 0 };
  const units = [patrol];
  let crossed = false, pursued = false;
  for (let tick = 0; tick < 310; tick++) {
    const time = now + tick * 50, at = location + 25 + tick * 0.35, aside = drivingOffset(at, -1);
    const runner = { slot: 0, at, aside, way: 1, speed: 7, level: 1,
      box: stateBox(sample(0, at, time, 7, aside - drivingOffset(at, 1)), "axia") };
    const before = patrol.side - medianAt(patrol.at);
    moveUnits(units, [runner], [runner], [], time, 0.05);
    const after = patrol.side - medianAt(patrol.at);
    if (before >= 0 && after < 0) {
      assert.equal(hasWall(patrol.at), false, "the police pass through an opening");
      crossed = true;
    }
    pursued ||= crossed && hasWall(patrol.at) && patrol.way === 1 && after < -1.1 && patrol.pace > 5;
  }
  assert.ok(crossed && pursued, `patrol ended at ${patrol.at.toFixed(1)} m, ${patrol.side.toFixed(1)} m off centre`);
});

test("traffic stops for a player or a sideways patrol and moves again when the lane clears", () => {
  const start = 10132, now = 1_000_000, stop = start + 30;
  for (const [slot, crosswise] of [[FIRST_UNIT + POLICE_UNITS, false], [LAST_UNIT - 1, true]]) {
    const offset = crosswise ? 0.4 : -1.4, aside = drivingOffset(stop, 1) + offset;
    const car = { slot, at: start, side: drivingOffset(start, 1) - 1.4, way: 1, pace: 13, lateral: 0,
      target: null, last: start, seen: now, tactic: "patrol", change: now + 60000, jump: 1, lane: 0, brake: false, disabled: 0 };
    const units = [car];
    const blocker = { slot: 0, at: stop, aside, way: crosswise ? -1 : 1, speed: 0,
      box: stateBox(sample(0, stop, now, 0, offset), "civic") };
    if (crosswise) [blocker.box.ax, blocker.box.az] = [blocker.box.az, -blocker.box.ax];
    for (let tick = 0; tick < 160; tick++) {
      moveUnits(units, [blocker], [], crosswise ? [blocker] : [], now + tick * 50, 0.05);
      assert.ok(car.at < stop - 2, `the ${crosswise ? "sideways patrol" : "stopped player"} remains in front`);
    }
    assert.ok(car.pace < 0.35, `traffic slowed to ${car.pace.toFixed(2)} m/s`);
    assert.ok(car.brake);
    const cleared = { ...blocker, at: stop + 70 };
    for (let tick = 160; tick < 210; tick++) moveUnits(units, [cleared], [], [], now + tick * 50, 0.05);
    assert.ok(car.pace > 5, "traffic moves again when the blocker leaves");
  }
});

test("team pursuits assign both roles and preserve a disconnected seat", () => {
  const { chase, seats, go } = room("teams", 4);
  assert.equal(chase.state.entries.filter(person => person.role === "police").length, 2);
  const runner = chase.state.entries.find(person => person.role === "runner");
  chase.depart(runner.token, go + 1000);
  assert.ok(chase.held().some(person => person.slot === runner.slot));
  chase.arrive(seats[runner.slot], go + 1500);
  assert.equal(runner.connected, true);
  assert.equal(chase.held().length, 0);
  assert.equal(chase.ask({ t: "chase-forfeit", id: chase.state.id - 1 }, seats[runner.slot], seats, go + 2000), false);
});

test("Team Escape requires the team quota and loss of police contact", () => {
  const { chase, seats, go } = room("escape", 2);
  const [a, b] = chase.state.entries;
  for (const driver of [a, b]) {
    driver.at = CHASE_FINISH + (driver === a ? 120 : -120);
    driver.progress = driver.at - driver.grid;
    driver.metres = driver.progress;
    driver.report = sample(driver.slot, driver.at, go, 4, drivingOffset(driver.at, -1) - drivingOffset(driver.at, 1));
    driver.heard = go;
  }
  chase.step(go);
  assert.equal(a.outcome, "driving");
  a.hidden = 8;
  a.level = a.heat = b.level = b.heat = 0;
  chase.state.units = [];
  chase.step(go + 100);
  assert.equal(a.outcome, "escaped");
  assert.equal(chase.state.phase, "running");
  b.hidden = 8;
  b.at = CHASE_FINISH + 8;
  b.progress = b.at - b.grid;
  b.metres = b.progress;
  b.report = sample(b.slot, b.at, go + 200, 4);
  chase.state.units = [];
  chase.step(go + 200);
  assert.equal(chase.state.winner, "runners");
});

test("a full lobby handles varied packet cadence with bounded traffic snapshots", () => {
  const { chase, seats, go } = room("wanted", 8);
  for (const driver of chase.state.entries) {
    driver.heat = 100;
    driver.level = 5;
    assert.ok(chase.see(driver.token, sample(driver.slot, driver.grid, go - 60, 0), go - 60));
  }
  let peak = 0;
  for (let tick = 0; tick < 190; tick++) {
    const now = go + tick * 50;
    for (const driver of chase.state.entries) {
      const period = 2 + driver.slot % 6;
      if (tick % period) continue;
      const distance = driver.grid + Math.max(0, tick * 0.75 - driver.slot * 0.5);
      assert.ok(chase.see(driver.token, sample(driver.slot, distance, now, 15), now));
    }
    chase.step(now);
    peak = Math.max(peak, chase.traffic(now).length);
  }
  assert.equal(peak, 15, "leave one patrol slot available to close the front of a box-in");
  assert.ok(encodeUnits(chase.traffic(go + 9600)).byteLength <= 769);
  assert.ok(chase.state.entries.every(driver => driver.outcome === "driving" && driver.metres > 120));
});

const endpoint = process.env.PURSUIT_TEST_WORKER;

test("real room sockets share countdowns, impacts, reinforcements and outcomes in all three modes", { skip: !endpoint, timeout: 45000 }, async () => {
  const sockets = new Set();
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(check, caption, timeout = 5000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (check()) return;
      await wait(25);
    }
    assert.fail("Timed out waiting for " + caption);
  }
  async function join(code, index, car = "s15") {
    const socket = new WebSocket(endpoint + "/room/" + code);
    const client = { socket, slot: null, race: null, view: null, traffic: [], impacts: [], players: [], close: null };
    sockets.add(socket);
    socket.binaryType = "arraybuffer";
    client.say = word => socket.send(JSON.stringify(word));
    socket.onopen = () => client.say({ t: "hello", v: PROTOCOL, token: "local-test-driver-" + index, name: "Driver " + index, build: encodeBuild({ ...DEFAULT_BUILD, car }), setup: DEFAULT_BUILD.setups[car] });
    socket.onclose = event => { client.close = event.code; sockets.delete(socket); };
    socket.onmessage = ({ data }) => {
      if (typeof data !== "string") {
        const traffic = decodeUnits(data), player = decodeState(data);
        if (traffic) client.traffic = traffic;
        if (player) client.players.push(player);
        return;
      }
      const word = parseServerMessage(data);
      if (word?.t === "welcome") { client.slot = word.slot; client.chases = word.chases; }
      if (word?.t === "race") client.race = word.race;
      if (word?.t === "chase") client.view = word.chase;
      if (word?.t === "chase-impact") client.impacts.push(word);
    };
    await until(() => client.slot !== null || client.close, "welcome in " + code);
    assert.notEqual(client.slot, null, "room closed with " + client.close);
    return client;
  }
  const timers = [];
  try {
    await Promise.all([
      async () => {
        const code = newRoomCode();
        const caught = await join(code, 17, "axia"), friend = await join(code, 18, "x50");
        caught.say({ t: "chase-setup", mode: "wanted" });
        await until(() => friend.view?.drivers.length === 2, "box-in lobby");
        for (const client of [caught, friend]) client.say({ t: "chase-ready", ready: true });
        await until(() => caught.view.drivers.every(driver => driver.ready), "box-in drivers ready");
        caught.say({ t: "chase-start" });
        await until(() => friend.view.phase === "countdown", "box-in countdown");
        function sendDrive(client) {
          const driver = client.view?.drivers.find(person => person.slot === client.slot);
          if (!driver || driver.outcome !== "driving" || client.socket.readyState !== WebSocket.OPEN) return;
          const now = Date.now(), going = client === friend && client.view.phase !== "countdown";
          const at = driver.grid + (going ? Math.max(0, Math.min(400, (now - client.view.go) * 0.017)) : 0);
          client.socket.send(encodeState(sample(client.slot, at, now, going ? 17 : 0)));
        }
        for (const client of [caught, friend]) {
          sendDrive(client);
          client.say({ t: "chase-grid", id: client.view.id });
          timers.push(setInterval(() => sendDrive(client), 125));
        }
        await until(() => friend.view?.captureFinished && friend.view?.winner === friend.slot, "a boxed-in driver is caught while their friend wins", 35000);
        const own = () => caught.view.drivers.find(driver => driver.slot === caught.slot);
        await until(() => own().outcome === "busted" && own().capture?.patrol.length === 2, "caught client receives both blocking patrols");
        caught.players.length = 0;
        await until(() => caught.players.some(packet => packet.slot === friend.slot && packet.velocity.some(value => Math.abs(value) > 5)), "the friend keeps sending live motion after the bust");
        assert.equal(caught.socket.readyState, WebSocket.OPEN);
        assert.equal(friend.socket.readyState, WebSocket.OPEN);
        caught.socket.close(1000);
        friend.socket.close(1000);
      },
      async () => {
        const code = newRoomCode();
        const ordinary = await join(code, 25);
        await join(code, 26);
        ordinary.say({ t: "race-start", kind: "time", route: "descent", road: "dry" });
        await until(() => ordinary.race?.phase === "joining", "ordinary race invitation");
        assert.equal(ordinary.view, null);
      },
      ...CHASE_MODES.map(mode => async () => {
        const code = newRoomCode();
        const a = await join(code, 0, "axia");
        const b = await join(code, 1, "x50");
        assert.ok(a.chases && b.chases);
        assert.equal(a.view, null);
        a.say({ t: "chase-setup", mode });
        await until(() => a.view?.drivers.length === 2 && b.view?.drivers.length === 2, "both lobby drivers");
        b.say({ t: "chase-setup", mode: mode === "wanted" ? "escape" : "wanted" });
        for (const client of [a, b]) client.say({ t: "chase-ready", ready: true });
        await until(() => a.view.drivers.every(driver => driver.ready), "ready states");
        assert.equal(a.view.mode, mode);
        a.say({ t: "chase-start" });
        await until(() => a.view.phase === "countdown" && b.view.phase === "countdown", "shared countdown", 7000);
        assert.equal(a.view.id, b.view.id);
        assert.equal(a.view.go, b.view.go);
        if (mode === "teams") assert.equal(a.view.drivers.filter(driver => driver.role === "police").length, 1);
        const sendPlace = client => {
          if (!client.view || client.view.phase === "finished" || client.socket.readyState !== WebSocket.OPEN) return;
          const driver = client.view.drivers.find(driver => driver.slot === client.slot);
          const now = Date.now(), ram = mode === "wanted" && client === b && client.view.phase === "running";
          const pace = ram ? 10 : 0;
          const at = driver.grid + (ram ? Math.min(4.5, (now - client.view.go) / 100) : 0);
          const packet = sample(client.slot, at, now, pace);
          if (client.socket.readyState === WebSocket.OPEN) client.socket.send(encodeState(packet));
        };
        for (const client of [a, b]) {
          sendPlace(client);
          client.say({ t: "chase-grid", id: client.view.id });
          timers.push(setInterval(() => sendPlace(client), 125));
        }
        await until(() => a.view.phase === "running" && b.view.phase === "running", "go in both clients", 14500);
        await until(() => a.traffic.length > 4 && b.traffic.length > 4 && a.players.length && b.players.length, "traffic and other player");
        let peer = b;
        if (mode === "wanted") {
          await until(() => a.impacts.some(hit => hit.against === b.slot) && b.impacts.some(hit => hit.against === a.slot), "authoritative collision in both clients");
          const push = a.impacts.find(hit => hit.against === b.slot), recoil = b.impacts.find(hit => hit.against === a.slot);
          const gain = Math.hypot(push.x, push.z), loss = Math.hypot(recoil.x, recoil.z);
          assert.ok(gain > loss && loss > 0);
          assert.ok(Math.abs(gain * carMass("axia") - loss * carMass("x50")) < 1e-6);
          console.log(`Two-socket rear-end at 36 km/h closing speed · Axia +${(gain * 3.6).toFixed(1)} km/h · X50 −${(loss * 3.6).toFixed(1)} km/h`);
          b.socket.close(1000);
          await until(() => b.close, "driver disconnect");
          const again = await join(code, 1, "x50");
          peer = again;
          assert.equal(again.slot, b.slot);
          await until(() => again.view?.id === a.view.id, "reconnected match");
          again.say({ t: "chase-forfeit", id: again.view.id });
          await until(() => a.view?.winner === a.slot && again.view?.winner === a.slot, "shared survival winner");
        } else {
          for (const client of mode === "teams" ? [a, b].filter(client => a.view.drivers.find(person => person.slot === client.slot).role === "runner") : [a, b])
            client.say({ t: "chase-forfeit", id: a.view.id });
          await until(() => a.view?.winner === "police" && b.view?.winner === "police", "shared team outcome");
        }
        a.say({ t: "race-start", kind: "time", route: "descent", road: "dry" });
        await until(() => a.view === null && peer.view === null && a.race?.phase === "joining" && peer.race?.phase === "joining", "a race in the same Online Room");
        assert.equal(a.socket.readyState, WebSocket.OPEN);
        assert.equal(peer.slot, b.slot);
        a.socket.close(1000);
        peer.socket.close(1000);
      }),
    ].map(run => run()));
  } finally {
    for (const timer of timers) clearInterval(timer);
    for (const socket of sockets) socket.close(1000);
  }
});
