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
   * @throws the error `busy` makes when the queue is full, or when the wait
   * reached `waitMs` before a slot freed
   */
  take(): Promise<void>;
  release(): void;
}

export function createSlots(limits: SlotLimits, busy: () => Error): Slots {
  let running = 0;
  const waiting: Waiter[] = [];
  return {
    async take() {
      if (running < limits.running) {
        running += 1;
        return;
      }
      if (waiting.length >= limits.waiting) throw busy();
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
