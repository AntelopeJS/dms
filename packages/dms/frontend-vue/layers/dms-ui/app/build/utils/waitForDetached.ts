/** How long an element gets to leave the page before the wait ends anyway. */
const DETACH_MAX_MS = 1000;

/** Waits until an element has left the page, its closing animation over. */
export function waitForDetached(element: HTMLElement | null): Promise<void> {
  const startedAt = performance.now();
  return new Promise((resolve) => {
    const check = () => {
      if (
        !element?.isConnected ||
        performance.now() - startedAt > DETACH_MAX_MS
      ) {
        resolve();
        return;
      }
      requestAnimationFrame(check);
    };
    check();
  });
}
