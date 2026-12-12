/** The keys a write holds from its first post until it settled: one write per key. */
export function createHolds() {
  const held = new Map<string, Promise<void>>();
  return {
    has: (key: string) => held.has(key),
    hold(keys: string[]): () => void {
      let resolve: () => void = () => undefined;
      const promise = new Promise<void>((done) => {
        resolve = done;
      });
      for (const key of keys) held.set(key, promise);
      return () => {
        for (const key of keys) if (held.get(key) === promise) held.delete(key);
        resolve();
      };
    },
    async settled(keys: string[]): Promise<void> {
      for (;;) {
        const running = keys.flatMap((key) => {
          const promise = held.get(key);
          return promise === undefined ? [] : [promise];
        });
        if (!running.length) return;
        await Promise.all(running);
      }
    },
  };
}
