import test from 'node:test';
import assert from 'node:assert/strict';

const store = () => ({ getItem: () => null, setItem() {} });
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), { location: { href: 'https://example.com/game' } }), history: { state: null, replaceState() {} },
  document: Object.assign(new EventTarget(), { hidden: false }), localStorage: store(), sessionStorage: store(),
});
const { net, leaveRoom } = await import('../multiplayer/connection.ts');
const { useRoomStore } = await import('../multiplayer/useRoomStore.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { hostOnline, joinOnline, openStage, playSolo, roomCodeIn, useStage } = await import('./stage.ts');

const CODE = 'abcdefghjkmn';
let opened;
net.open = url => { opened = url; return { close() {}, readyState: 0 }; };
test.beforeEach(() => { leaveRoom(); opened = null; useStage.setState({ stage: 'opening', joining: false }); useGameStore.setState({ paused: false }); });
test.after(() => leaveRoom());

test('the game opens with the start screen, an invitation goes straight to its room', () => {
  openStage(false);
  assert.equal(useStage.getState().stage, 'start');
  openStage(true);
  assert.equal(useStage.getState().stage, 'drive');
});

test('solo drives off without a room', () => {
  useGameStore.setState({ paused: true });
  playSolo();
  assert.deepEqual([useStage.getState().stage, useGameStore.getState().paused, useRoomStore.getState().status, opened], ['drive', false, 'solo', null]);
});

test('a new room waits in the menu, where the invite link is', () => {
  hostOnline();
  assert.deepEqual([useStage.getState().stage, useStage.getState().joining, useGameStore.getState().paused, useRoomStore.getState().status], ['drive', false, true, 'connecting']);
});

test('a friend drives off once the room answers', () => {
  assert.equal(joinOnline(`https://example.com/game?room=${CODE}`), true);
  assert.ok(opened.endsWith(`/room/${CODE}`));
  assert.deepEqual([useStage.getState().stage, useStage.getState().joining, useGameStore.getState().paused], ['drive', true, true]);
});

test('an incomplete link stays on the start screen', () => {
  openStage(false);
  for (const text of ['', 'hello', 'https://example.com/game', 'https://example.com/game?room=abc']) assert.equal(joinOnline(text), false);
  assert.deepEqual([useStage.getState().stage, opened], ['start', null]);
});

test('the room is found however the link was copied', () => {
  for (const text of [CODE, ` ${CODE}\n`, `https://example.com/game?room=${CODE}`, `example.com/game?x=1&room=${CODE}#top`, `Come drive! https://example.com/game?room=${CODE} now`])
    assert.equal(roomCodeIn(text), CODE, text);
  assert.equal(roomCodeIn(`https://example.com/game?room=${CODE}x`), null);
});
