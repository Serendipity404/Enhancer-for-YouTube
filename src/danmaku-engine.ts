import type { DanmakuMessage } from "./danmaku-data";
export interface EngineOptions {
  fontSize: number;
  speed: number;
  density: string;
  area: string;
}
export interface Flight {
  serial: number;
  message: DanmakuMessage;
  lane: number;
  width: number;
  start: number;
  duration: number;
}
export class DanmakuEngine {
  private pool: DanmakuMessage[] = [];
  private pending: DanmakuMessage[] = [];
  private lastShown = new Map<string, number>();
  private cursor = 0;
  private serial = 0;
  private clock = 0;
  private nextAt = 0;
  private width = 0;
  private height = 0;
  private signature = "";
  private options: EngineOptions = {
    fontSize: 22,
    speed: 120,
    density: "sparse",
    area: "half",
  };
  readonly active = new Map<number, Flight>();
  dropped = 0;
  constructor(readonly live: boolean) {}
  configure(width: number, height: number, options: EngineOptions): boolean {
    const signature = [
      width,
      height,
      options.fontSize,
      options.speed,
      options.area,
    ].join(":");
    this.options = { ...options };
    this.width = width;
    this.height = height;
    if (this.signature === signature) return false;
    this.signature = signature;
    this.clearActive();
    return true;
  }
  add(messages: DanmakuMessage[], now: number) {
    if (this.live) {
      this.expire(now);
      for (const m of messages) {
        if (
          this.pending.some((p) => p.id === m.id) ||
          [...this.active.values()].some((p) => p.message.id === m.id)
        )
          continue;
        this.pending.push({ ...m, at: Math.min(now, m.at ?? now) });
        if (this.pending.length > 80) {
          this.pending.shift();
          this.dropped++;
        }
      }
      this.expire(now);
    } else
      for (const m of messages)
        if (this.pool.length < 100 && !this.pool.some((p) => p.id === m.id))
          this.pool.push(m);
  }
  private expire(now: number) {
    const size = this.pending.length;
    this.pending = this.pending.filter((m) => now - (m.at ?? now) <= 30000);
    this.dropped += size - this.pending.length;
  }
  clearActive() {
    this.active.clear();
    this.nextAt = this.clock;
  }
  remove(id?: string, authorId?: string): number[] {
    const matches = (m: DanmakuMessage) =>
      id ? m.id === id : !!authorId && m.authorId === authorId;
    this.pending = this.pending.filter((m) => !matches(m));
    this.pool = this.pool.filter((m) => !matches(m));
    const removed: number[] = [];
    for (const [serial, f] of this.active)
      if (matches(f.message)) {
        this.active.delete(serial);
        removed.push(serial);
      }
    return removed;
  }
  step(
    delta: number,
    now: number,
    measure: (text: string) => number,
  ): { started: Flight[]; removed: number[] } {
    this.clock += Math.max(0, delta);
    this.expire(now);
    const removed: number[] = [];
    for (const [id, f] of this.active)
      if (this.clock - f.start >= f.duration) {
        this.active.delete(id);
        removed.push(id);
      }
    const result = { started: [] as Flight[], removed };
    if (
      this.clock < this.nextAt ||
      this.width <= 0 ||
      this.height <= 0 ||
      this.active.size >= 16
    )
      return result;
    const ratio =
      this.options.area === "quarter"
        ? 0.25
        : this.options.area === "safe"
          ? 0.75
          : 0.5;
    const lanes = Math.max(
      0,
      Math.min(
        8,
        Math.floor((this.height * ratio - 16) / (this.options.fontSize + 8)),
      ),
    );
    let lane = -1;
    for (let i = 0; i < lanes; i++) {
      const latest = [...this.active.values()]
        .filter((f) => f.lane === i)
        .sort((a, b) => b.start - a.start || b.serial - a.serial)[0];
      if (
        !latest ||
        this.width +
          latest.width -
          ((this.clock - latest.start) * this.options.speed) / 1000 <=
          this.width - 32
      ) {
        lane = i;
        break;
      }
    }
    if (lane < 0) return result;
    let message: DanmakuMessage | undefined;
    if (this.live) message = this.pending.shift();
    else
      for (let i = 0; i < this.pool.length; i++) {
        const candidate = this.pool[this.cursor++ % this.pool.length];
        if (
          this.clock - (this.lastShown.get(candidate.id) ?? -Infinity) >=
          20000
        ) {
          message = candidate;
          break;
        }
      }
    if (!message) return result;
    const width = Math.max(1, measure(message.text));
    const flight: Flight = {
      serial: ++this.serial,
      message,
      lane,
      width,
      start: this.clock,
      duration: ((this.width + width) / this.options.speed) * 1000,
    };
    this.active.set(flight.serial, flight);
    this.lastShown.set(message.id, this.clock);
    // Live IDs are bounded by the source; the engine only needs pending/active IDs.
    if (this.live) this.lastShown.delete(message.id);
    this.nextAt =
      this.clock +
      (this.options.density === "dense"
        ? 700
        : this.options.density === "normal"
          ? 1300
          : 2400);
    result.started.push(flight);
    return result;
  }
  hasWork() {
    return (
      this.active.size > 0 ||
      (this.live ? this.pending.length > 0 : this.pool.length > 0)
    );
  }
  snapshot() {
    return {
      pool: this.pool.length,
      queued: this.pending.length,
      onscreen: this.active.size,
      dropped: this.dropped,
      lanes: Math.max(
        0,
        Math.min(
          8,
          Math.floor(
            (this.height *
              (this.options.area === "quarter"
                ? 0.25
                : this.options.area === "safe"
                  ? 0.75
                  : 0.5) -
              16) /
              (this.options.fontSize + 8),
          ),
        ),
      ),
    };
  }
}
