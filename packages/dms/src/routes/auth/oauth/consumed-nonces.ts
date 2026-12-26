/** What became of a nonce handed to {@link ConsumedNonces.consume}. */
export type NonceOutcome = "consumed" | "already_consumed" | "full";

/**
 * The nonces used up lately, in memory and per process. Each one is kept for
 * the same time, so the first ones in end first and a call only looks at those
 * that ended. Once it holds `max` nonces it takes no other: forgetting one
 * early would let its state be used again.
 */
export class ConsumedNonces {
  private readonly endsAt = new Map<string, number>();

  /**
   * @param ttlMs How long a nonce is kept: the lifetime of what it is part of
   * @param max Nonces kept at most
   */
  constructor(
    private readonly ttlMs: number,
    private readonly max: number,
  ) {}

  consume(nonce: string, now: number): NonceOutcome {
    this.dropEnded(now);
    if (this.endsAt.has(nonce)) return "already_consumed";
    if (this.endsAt.size >= this.max) return "full";
    this.endsAt.set(nonce, now + this.ttlMs);
    return "consumed";
  }

  private dropEnded(now: number): void {
    for (const [nonce, endsAt] of this.endsAt) {
      if (endsAt > now) return;
      this.endsAt.delete(nonce);
    }
  }
}
