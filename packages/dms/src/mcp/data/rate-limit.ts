/** How many calls a key may make at once, and how fast it earns them back. */
export interface CallBudget {
  /** Calls a key may make in a burst: the size of its bucket. */
  burst: number;
  /** Calls a key earns back per second, up to `burst`. */
  perSecond: number;
  /** Keys kept at most; the ones used least recently go first beyond it. */
  maxKeys: number;
}

interface Bucket {
  calls: number;
  at: number;
}

const MS_PER_SECOND = 1000;

/**
 * Counts calls per key in a token bucket refilled continuously: a key may make
 * `burst` calls at once, then `perSecond` calls a second. In memory and per
 * process, like the auth routes' throttles: a deployment of several instances
 * multiplies the budget by their number.
 */
export class CallLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(private readonly budget: CallBudget) {}

  /**
   * Takes one call from `key`'s bucket at `now`.
   *
   * @returns 0 when the call is allowed, else how many milliseconds `key`
   * waits until its next call is
   */
  take(key: string, now: number): number {
    const bucket = this.refilled(key, now);
    if (bucket.calls >= 1) {
      bucket.calls -= 1;
      return 0;
    }
    return Math.ceil(
      ((1 - bucket.calls) * MS_PER_SECOND) / this.budget.perSecond,
    );
  }

  private refilled(key: string, now: number): Bucket {
    const known = this.buckets.get(key);
    const elapsed = known === undefined ? 0 : Math.max(0, now - known.at);
    const bucket: Bucket = {
      calls:
        known === undefined
          ? this.budget.burst
          : Math.min(
              this.budget.burst,
              known.calls + (elapsed * this.budget.perSecond) / MS_PER_SECOND,
            ),
      at: now,
    };
    this.buckets.delete(key);
    this.buckets.set(key, bucket);
    for (const oldest of this.buckets.keys()) {
      if (this.buckets.size <= this.budget.maxKeys) break;
      this.buckets.delete(oldest);
    }
    return bucket;
  }
}
