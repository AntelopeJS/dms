/** Runs `task` once the browser is idle, and returns what cancels it. */
export type IdleScheduler = (task: () => void) => () => void;

/** The idle callback where the browser has one, a short timer elsewhere. */
export const scheduleIdle: IdleScheduler = (task) => {
  if ("requestIdleCallback" in window) {
    const id = window.requestIdleCallback(task, { timeout: 200 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(task, 16);
  return () => clearTimeout(id);
};

/** Mounts what is asked of it one at a time, one per idle period. */
export interface MountQueue {
  /**
   * Queues `mount`, run in its turn once the browser is idle.
   *
   * @returns What takes it out of the queue, when its turn has not come yet
   */
  request: (mount: () => void) => () => void;
}

/**
 * A queue that runs one mount per idle period, in the order they were asked,
 * so a canvas that asks for many live previews at once stays responsive: each
 * preview costs one idle period of the main thread, never all of them in one
 * frame.
 */
export function createMountQueue(
  schedule: IdleScheduler = scheduleIdle,
): MountQueue {
  const waiting: Array<() => void> = [];
  let cancelTurn: (() => void) | undefined;

  function next(): void {
    cancelTurn = undefined;
    const mount = waiting.shift();
    if (!mount) return;
    mount();
    if (waiting.length) cancelTurn = schedule(next);
  }

  return {
    request(mount) {
      waiting.push(mount);
      cancelTurn ??= schedule(next);
      return () => {
        const at = waiting.indexOf(mount);
        if (at >= 0) waiting.splice(at, 1);
        if (!waiting.length) {
          cancelTurn?.();
          cancelTurn = undefined;
        }
      };
    },
  };
}
