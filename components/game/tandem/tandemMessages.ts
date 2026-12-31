// What two players in a room tell each other about a tandem run. The room server passes on every packet that is as long as a car's, so it needs to know nothing of them. Pages from before then ignore them, because the first byte is not their protocol.
import { MAX_PLAYERS, STATE_BYTES } from "../multiplayer/protocol.ts";

const MARK = 0xd7;
const KINDS = ["invite", "yes", "no", "ready", "go", "again", "leave"] as const;
export type TandemKind = (typeof KINDS)[number];
/** `run` counts the runs of a pair from 1. `time` is the server's clock at Go. `layout` must be the same for both. */
export type TandemMessage = { from: number; to: number; kind: TandemKind; pair: number; run: number; time: number; layout: number };

/** The server writes the sender into the second byte. */
export function encodeTandem({ to, kind, pair, run, time, layout }: Omit<TandemMessage, "from">): ArrayBuffer {
  const data = new ArrayBuffer(STATE_BYTES), view = new DataView(data);
  view.setUint8(0, MARK);
  view.setUint8(2, KINDS.indexOf(kind));
  view.setUint8(3, to);
  view.setUint8(4, layout);
  view.setUint16(6, run, true);
  view.setUint32(8, Math.round(time) % 2 ** 32, true);
  view.setUint32(12, pair, true);
  return data;
}

export function decodeTandem(data: ArrayBuffer): TandemMessage | null {
  if (data.byteLength !== STATE_BYTES) return null;
  const view = new DataView(data), kind = KINDS[view.getUint8(2)], from = view.getUint8(1), to = view.getUint8(3);
  if (view.getUint8(0) !== MARK || !kind || from >= MAX_PLAYERS || to >= MAX_PLAYERS) return null;
  return { from, to, kind, layout: view.getUint8(4), run: view.getUint16(6, true), time: view.getUint32(8, true), pair: view.getUint32(12, true) };
}
