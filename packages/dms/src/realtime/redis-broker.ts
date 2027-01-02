import { Logging } from "@antelopejs/interface-core/logging";
import type { GetClient } from "@antelopejs/interface-redis";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import {
  InMemoryBroker,
  type KvStore,
  REALTIME_RESUMED_TOPIC,
  type RealtimeBroker,
  type RealtimeEvent,
  type RealtimeEventHandler,
  type TenantView,
  type Unsubscribe,
} from "./broker";

type RedisClient = Awaited<ReturnType<typeof GetClient>>;

/** Loads the optional redis interface on first use, so a module whose install skipped it still loads. */
const getSharedClient = async (): Promise<RedisClient> => {
  const { GetClient: getClient } = await import("@antelopejs/interface-redis");
  return getClient();
};

const REDIS_CHANNEL = "dms:realtime";
/**
 * How often the subscriber PINGs Redis. A subscriber never writes otherwise,
 * so a session that died without a close (a master gone behind a proxy that
 * keeps the session open) goes unnoticed until the proxy times it out, an hour
 * behind redis-ha's HAProxy. A PING is valid in subscriber mode; with the
 * client's `socketTimeout`, one left unanswered drops the session, and ioredis
 * reconnects and resubscribes.
 */
export const SUBSCRIBER_HEARTBEAT_MS = 15_000;
const SCAN_BATCH_SIZE = 100;

const buildKvStore = (ensureInit: () => Promise<RedisClient>): KvStore => ({
  async hset(hash, field, value) {
    const client = await ensureInit();
    await client.hset(hash, field, value);
  },
  async hdel(hash, fields) {
    const client = await ensureInit();
    await client.hdel(hash, ...fields);
  },
  async hget(hash, field) {
    const client = await ensureInit();
    return (await client.hget(hash, field)) ?? undefined;
  },
  async hgetall(hash) {
    const client = await ensureInit();
    return (await client.hgetall(hash)) ?? {};
  },
  async scan(pattern) {
    const client = await ensureInit();
    const found: string[] = [];
    let cursor = "0";
    do {
      const [next, batch] = await client.scan(
        cursor,
        "MATCH",
        pattern,
        "COUNT",
        SCAN_BATCH_SIZE,
      );
      found.push(...batch);
      cursor = next;
    } while (cursor !== "0");
    return found;
  },
  async setex(key, seconds, value) {
    const client = await ensureInit();
    await client.setex(key, seconds, value);
  },
  async del(keys) {
    const client = await ensureInit();
    await client.del(...keys);
  },
});

const isRealtimeEvent = (value: unknown): value is RealtimeEvent =>
  !!value &&
  typeof value === "object" &&
  "topic" in value &&
  typeof value.topic === "string" &&
  "type" in value &&
  typeof value.type === "string";

export class RedisBroker implements RealtimeBroker {
  private readonly local = new InMemoryBroker();
  private subscriber?: RedisClient;
  private heartbeat?: ReturnType<typeof setInterval>;
  private initPromise?: Promise<RedisClient>;
  private isReceiving = false;

  /** @param resolveClient Answers the shared Redis client; defaults to the redis interface's. */
  constructor(
    private readonly resolveClient: () => Promise<RedisClient> = getSharedClient,
  ) {}

  private ensureInit(): Promise<RedisClient> {
    this.initPromise ??= this.initialize().catch((error: unknown) => {
      this.initPromise = undefined;
      throw error;
    });
    return this.initPromise;
  }

  private async initialize(): Promise<RedisClient> {
    const client = await this.resolveClient();
    this.subscriber = client.duplicate();
    let connectionLost = false;
    this.subscriber.on("error", (error: Error) => {
      if (connectionLost) return;
      connectionLost = true;
      Logging.Warn("RedisBroker: subscriber connection lost", error);
    });
    this.subscriber.on("ready", () => {
      if (!connectionLost) return;
      connectionLost = false;
      Logging.Info("RedisBroker: subscriber connection restored");
    });
    this.subscriber.on("message", (_channel: string, message: string) =>
      this.dispatchMessage(message),
    );
    const { subscriber } = this;
    try {
      await this.startReceiving(subscriber);
    } catch (error) {
      this.subscriber = undefined;
      subscriber.disconnect();
      throw error;
    }
    subscriber.on("close", () => {
      this.isReceiving = false;
    });
    subscriber.on("ready", () =>
      fireAndForget(this.resume(subscriber), "redis broker resubscription"),
    );
    this.heartbeat = setInterval(() => {
      subscriber.ping().catch(() => undefined);
    }, SUBSCRIBER_HEARTBEAT_MS);
    this.heartbeat.unref();
    return client;
  }

  private async startReceiving(subscriber: RedisClient): Promise<void> {
    await subscriber.subscribe(REDIS_CHANNEL);
    this.local.restartHistory();
    this.isReceiving = true;
  }

  /** Receives again after a gap, then tells this server's subscribers of {@link REALTIME_RESUMED_TOPIC}. */
  private async resume(subscriber: RedisClient): Promise<void> {
    await this.startReceiving(subscriber);
    await this.local.publish({
      topic: REALTIME_RESUMED_TOPIC,
      type: "resumed",
      ts: Date.now(),
    });
  }

  private dispatchMessage(message: string): void {
    try {
      const event: unknown = JSON.parse(message);
      if (!isRealtimeEvent(event)) return;
      fireAndForget(this.local.publish(event), "realtime event dispatch");
    } catch (error) {
      Logging.Warn("RedisBroker: failed to parse incoming message", error);
    }
  }

  async publish(event: RealtimeEvent): Promise<void> {
    const client = await this.ensureInit();
    await client.publish(REDIS_CHANNEL, JSON.stringify(event));
  }

  subscribe(topic: string, handler: RealtimeEventHandler): Unsubscribe {
    fireAndForget(this.ensureInit(), "redis broker initialization");
    return this.local.subscribe(topic, handler);
  }

  unchangedSince(topic: string, view: TenantView): number | undefined {
    return this.isReceiving
      ? this.local.unchangedSince(topic, view)
      : undefined;
  }

  getKvStore(): KvStore {
    return buildKvStore(() => this.ensureInit());
  }

  async close(): Promise<void> {
    clearInterval(this.heartbeat);
    if (this.subscriber) {
      await this.subscriber.unsubscribe(REDIS_CHANNEL);
      await this.subscriber.quit();
    }
    await this.local.close?.();
  }
}
