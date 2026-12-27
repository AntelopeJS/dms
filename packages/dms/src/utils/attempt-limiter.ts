import { createHmac, randomBytes } from "node:crypto";

const SLOT_SEED_BYTES = 32;

/**
 * Counts tries per key over a fixed window and refuses a key once it reached
 * its limit, until its window ends. In memory and per process, like
 * the other throttles of the auth routes: a deployment of several instances
 * multiplies each budget by their number.
 *
 * A count is never dropped before its window ends, however many keys are
 * tried. Once `maxKeys` keys have a window of their own, the keys that come
 * next share `maxKeys` more windows, picked by a hash nobody outside the
 * process can compute.
 */
export class AttemptLimiter {
  /** In the order they started, so the first ones end first. */
  private readonly own = new Map<string, AttemptWindow>();
  private readonly shared = new Map<number, AttemptWindow>();
  private readonly slotSeed = randomBytes(SLOT_SEED_BYTES);

  /**
   * @param limit Tries a key may take within one window
   * @param windowMs Length of the window, from the key's first try
   * @param maxKeys Keys counted on their own at most
   */
  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxKeys: number,
  ) {}

  /** Whether `key` used up its tries for the current window. */
  isBlocked(key: string, now: number): boolean {
    const window = this.liveWindow(key, now);
    return window !== undefined && window.tries >= this.limit;
  }

  /** Takes a try of `key`, whether or not any is left. */
  take(key: string, now: number): void {
    const window = this.liveWindow(key, now);
    if (window) {
      window.tries += 1;
      return;
    }
    this.dropEnded(now);
    const started = { startedAt: now, tries: 1 };
    if (this.own.size < this.maxKeys) this.own.set(key, started);
    else this.shared.set(this.slotOf(key), started);
  }

  /** Gives back one try of `key`, which turned out not to count. */
  giveBack(key: string): void {
    const window = this.own.get(key) ?? this.shared.get(this.slotOf(key));
    if (window && window.tries > 0) window.tries -= 1;
  }

  /**
   * Forgets the tries of `key`, once it proved itself. Of a window it shares,
   * only the try that proved it is given back.
   */
  reset(key: string): void {
    if (!this.own.delete(key)) this.giveBack(key);
  }

  private liveWindow(key: string, now: number): AttemptWindow | undefined {
    const own = this.own.get(key);
    if (own && this.isLive(own, now)) return own;
    this.own.delete(key);
    if (this.shared.size === 0) return undefined;
    const shared = this.shared.get(this.slotOf(key));
    return shared && this.isLive(shared, now) ? shared : undefined;
  }

  private isLive(window: AttemptWindow, now: number): boolean {
    return now - window.startedAt < this.windowMs;
  }

  private dropEnded(now: number): void {
    for (const [key, window] of this.own) {
      if (this.isLive(window, now)) return;
      this.own.delete(key);
    }
  }

  private slotOf(key: string): number {
    const digest = createHmac("sha256", this.slotSeed).update(key).digest();
    return digest.readUInt32BE() % this.maxKeys;
  }
}

interface AttemptWindow {
  startedAt: number;
  tries: number;
}
