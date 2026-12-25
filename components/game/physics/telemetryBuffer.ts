import type { Telemetry } from "../stores/useGameStore";

/** Physics can step several times per rendered frame; only the newest values are worth publishing. */
export class TelemetryBuffer {
  private pending: Partial<Telemetry> | null = null;

  write(next: Partial<Telemetry>) {
    this.pending = Object.assign(this.pending ?? {}, next);
  }

  flush(publish: (telemetry: Partial<Telemetry>) => void) {
    const telemetry = this.pending;
    if (!telemetry) return false;
    this.pending = null;
    publish(telemetry);
    return true;
  }

  clear() {
    this.pending = null;
  }
}
