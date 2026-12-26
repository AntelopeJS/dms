import { AsyncLocalStorage } from "node:async_hooks";

const sharing = new AsyncLocalStorage<object>();

export function shareReads<T>(work: () => Promise<T>): Promise<T> {
  return sharing.run({}, work);
}

export function sharedRead<Args extends string[], T>(
  read: (...args: Args) => Promise<T>,
): (...args: Args) => Promise<T> {
  const answers = new WeakMap<object, Map<string, Promise<T>>>();
  return (...args) => {
    const work = sharing.getStore();
    if (!work) return read(...args);
    const known = answers.get(work) ?? new Map<string, Promise<T>>();
    answers.set(work, known);
    const key = JSON.stringify(args);
    const answer = known.get(key) ?? read(...args);
    known.set(key, answer);
    void answer.catch(() => known.delete(key));
    return answer;
  };
}
