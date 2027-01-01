import { decodeState, encodeState, STATE_BYTES, type CarState } from "../multiplayer/protocol.ts";
import { FIRST_UNIT, LAST_UNIT } from "./chaseMessages.ts";

/** Pursuit vehicles ride on the room socket in one batch. Existing player packets keep their wire format. */
const NPC_PACKET = 0x63;

export function encodeUnits(states: CarState[]): ArrayBuffer {
  const batch = new Uint8Array(1 + states.length * STATE_BYTES), scratch = new ArrayBuffer(STATE_BYTES);
  batch[0] = NPC_PACKET;
  states.forEach((state, index) => batch.set(new Uint8Array(encodeState(state, scratch)), 1 + index * STATE_BYTES));
  return batch.buffer;
}

export function decodeUnits(batch: ArrayBuffer): CarState[] | null {
  if (batch.byteLength < 1 || new Uint8Array(batch, 0, 1)[0] !== NPC_PACKET ||
    (batch.byteLength - 1) % STATE_BYTES || batch.byteLength > 1 + (LAST_UNIT - FIRST_UNIT) * STATE_BYTES) return null;
  const states: CarState[] = [], slots = new Set<number>();
  for (let at = 1; at < batch.byteLength; at += STATE_BYTES) {
    const state = decodeState(batch.slice(at, at + STATE_BYTES), true);
    if (!state || state.slot < FIRST_UNIT || slots.has(state.slot)) return null;
    slots.add(state.slot);
    states.push(state);
  }
  return states;
}
