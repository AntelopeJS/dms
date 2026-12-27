import { Logging } from "@antelopejs/interface-core/logging";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import type { KvStore } from "./broker";

const HEARTBEAT_KEY_PREFIX = "dms:realtime:instance:";
const HEARTBEAT_TTL_SECONDS = 60;
export const HEARTBEAT_REFRESH_MS = 20_000;
/** An entry of a killed instance turns stale once its key expired, after three beats. */
const BEATS_PER_SWEEP = 3;
const HEARTBEAT_VALUE = "1";

export const heartbeatKey = (instanceId: string): string =>
  `${HEARTBEAT_KEY_PREFIX}${instanceId}`;

export type StopHeartbeat = () => Promise<void>;

/**
 * Keeps this instance's key alive, from the first beat Redis accepts.
 *
 * @param sweep Drops what instances with no key left behind; runs with the
 *   first accepted beat, then with one in {@link BEATS_PER_SWEEP}
 */
export async function startHeartbeat(
  kv: KvStore,
  instanceId: string,
  sweep: () => Promise<void>,
): Promise<StopHeartbeat> {
  const key = heartbeatKey(instanceId);
  let accepted = 0;
  const beat = async () => {
    try {
      await kv.setex(key, HEARTBEAT_TTL_SECONDS, HEARTBEAT_VALUE);
      if (accepted++ % BEATS_PER_SWEEP === 0) await sweep();
    } catch (error) {
      Logging.Warn("Realtime: heartbeat refresh or sweep failed", error);
    }
  };
  const timer = setInterval(
    () => fireAndForget(beat(), "realtime heartbeat"),
    HEARTBEAT_REFRESH_MS,
  );
  timer.unref?.();
  await beat();
  return async () => {
    clearInterval(timer);
    await kv.del([key]);
  };
}

export async function listLiveInstanceIds(kv: KvStore): Promise<Set<string>> {
  const keys = await kv.scan(`${HEARTBEAT_KEY_PREFIX}*`);
  const ids = new Set<string>();
  for (const key of keys) {
    if (key.startsWith(HEARTBEAT_KEY_PREFIX)) {
      ids.add(key.slice(HEARTBEAT_KEY_PREFIX.length));
    }
  }
  return ids;
}
