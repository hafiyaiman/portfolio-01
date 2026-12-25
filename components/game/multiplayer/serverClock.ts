const WRAP = 2 ** 32;

/** Milliseconds from `earlier` to `later`, for clocks that wrap at 32 bits. Keeps fractions. */
export function since(later: number, earlier: number): number {
  return ((((later - earlier + WRAP / 2) % WRAP) + WRAP) % WRAP) - WRAP / 2;
}

type Sample = { offset: number; rtt: number };

/** Estimates the server's clock from ping and pong. */
export class ServerClock {
  private samples: Sample[] = [];
  private best: Sample | null = null;
  private offset: number | null = null;
  private last = 0;

  get ready() { return this.best !== null; }
  get rtt() { return this.best?.rtt ?? 0; }

  addSample(sentAt: number, receivedAt: number, server: number) {
    const sample = { offset: server - (sentAt + receivedAt) / 2, rtt: receivedAt - sentAt };
    // Both cannot be right: performance.now() stands still while some systems sleep.
    if (this.best && Math.abs(since(sample.offset, this.best.offset)) > (sample.rtt + this.best.rtt) / 2 + 50) this.samples = [];
    this.samples.push(sample);
    if (this.samples.length > 8) this.samples.shift();
    this.best = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
  }

  /** Server time in ms. Moves gently to a better estimate, so no car jumps. */
  now(local: number): number {
    if (!this.best) return 0;
    const behind = this.offset === null ? Infinity : since(this.best.offset, this.offset);
    if (this.offset === null || Math.abs(behind) > 500) this.offset = this.best.offset;
    else {
      const most = Math.max(0, local - this.last) * 0.05;
      this.offset += Math.min(most, Math.max(-most, behind));
    }
    this.last = local;
    return (((local + this.offset) % WRAP) + WRAP) % WRAP;
  }

  reset() {
    this.samples = [];
    this.best = null;
    this.offset = null;
  }
}
