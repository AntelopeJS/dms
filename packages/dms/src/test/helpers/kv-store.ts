import type { KvStore } from "../../realtime";

const MS_PER_SECOND = 1000;

/** A {@link KvStore} in memory. Its keys expire on `now`, a clock the test may move. */
export function createKv(now: () => number = Date.now) {
  const hashes = new Map<string, Map<string, string>>();
  const expiries = new Map<string, number>();
  const hashOf = (hash: string): Map<string, string> => {
    const existing = hashes.get(hash);
    if (existing) return existing;
    const created = new Map<string, string>();
    hashes.set(hash, created);
    return created;
  };
  const liveKeys = () =>
    [...expiries].filter(([, end]) => end > now()).map(([key]) => key);
  return {
    hset: async (hash, field, value) => {
      hashOf(hash).set(field, value);
    },
    hget: async (hash, field) => hashOf(hash).get(field),
    hdel: async (hash, fields) => {
      for (const field of fields) hashOf(hash).delete(field);
    },
    hgetall: async (hash) => Object.fromEntries(hashOf(hash)),
    scan: async (pattern) =>
      [...hashes.keys(), ...liveKeys()].filter((key) =>
        key.startsWith(pattern.replace("*", "")),
      ),
    setex: async (key, seconds, _value: string) => {
      expiries.set(key, now() + seconds * MS_PER_SECOND);
    },
    del: async (keys) => {
      for (const key of keys) expiries.delete(key);
    },
  } satisfies KvStore;
}
