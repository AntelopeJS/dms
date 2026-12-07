/** How many holders a gate lets through at once, how many callers may wait, and for how long. */
export interface SlotLimits {
  running: number;
  waiting: number;
  waitMs: number;
}

interface Waiter {
  grant: () => void;
  timer: NodeJS.Timeout;
}

/**
 * A first-come gate: at most `running` holders at once, and at most `waiting`
 * callers queued behind them, each for at most `waitMs`.
 */
export interface Slots {
  /**
   * Waits for a slot, which the caller hands back with {@link Slots.release}.
   *
   * @param wait Whether to queue behind the holders: without it, a caller
   * that finds every slot held is refused at once, so what it is answered and
   * when does not depend on how long the holders keep their slots.
   * @throws the error `busy` makes when the queue is full, when the caller
   * does not wait, or when the wait reached `waitMs` before a slot freed
   */
  take(wait?: boolean): Promise<void>;
  release(): void;
}

export function createSlots(limits: SlotLimits, busy: () => Error): Slots {
  let running = 0;
  const waiting: Waiter[] = [];
  return {
    async take(wait = true) {
      if (running < limits.running) {
        running += 1;
        return;
      }
      if (!wait || waiting.length >= limits.waiting) throw busy();
      await new Promise<void>((resolve, reject) => {
        const waiter: Waiter = {
          grant: () => {
            clearTimeout(waiter.timer);
            resolve();
          },
          timer: setTimeout(() => {
            waiting.splice(waiting.indexOf(waiter), 1);
            reject(busy());
          }, limits.waitMs).unref(),
        };
        waiting.push(waiter);
      });
    },
    release() {
      const next = waiting.shift();
      if (next === undefined) running -= 1;
      else next.grant();
    },
  };
}
