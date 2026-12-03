const listeners = new Set<() => void>();
let version = 0;

/**
 * How many times what modules register or run changed: a page, category or
 * module root came or went, or a store operation settled. A reader that
 * derived something from the registries compares it to the value it read.
 */
export function modulesVersion(): number {
  return version;
}

/** Records that what modules register or run changed, and tells the listeners. */
export function signalModulesChanged(): void {
  version += 1;
  for (const listener of listeners) listener();
}

/** Calls `listener` each time {@link signalModulesChanged} runs; the function it answers stops that. */
export function onModulesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
