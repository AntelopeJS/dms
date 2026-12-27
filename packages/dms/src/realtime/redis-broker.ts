import { Logging } from "@antelopejs/interface-core/logging";
import type { GetClient } from "@antelopejs/interface-redis";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import {
  InMemoryBroker,
  type KvStore,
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

const buildKvStore = (
  ensureInit: () => Promise<void>,
  getClient: () => RedisClient | undefined,
): KvStore => ({
  async hset(hash, field, value) {
    await ensureInit();
    const client = getClient();
    if (!client) return;
    await client.hset(hash, field, value);
  },
  async hdel(hash, fields) {
    if (fields.length === 0) return;
    await ensureInit();
    const client = getClient();
    if (!client) return;
    await client.hdel(hash, ...fields);
  },
  async hget(hash, field) {
    await ensureInit();
    const client = getClient();
    if (!client) return undefined;
    return (await client.hget(hash, field)) ?? undefined;
  },
  async hgetall(hash) {
    await ensureInit();
    const client = getClient();
    if (!client) return {};
    return (await client.hgetall(hash)) ?? {};
  },
  async scan(pattern) {
    await ensureInit();
    const client = getClient();
    if (!client) return [];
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
    await ensureInit();
    const client = getClient();
    if (!client) return;
    await client.setex(key, seconds, value);
  },
  async del(keys) {
    if (keys.length === 0) return;
    await ensureInit();
    const client = getClient();
    if (!client) return;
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
  private publisher?: RedisClient;
  private subscriber?: RedisClient;
  private heartbeat?: ReturnType<typeof setInterval>;
  private initPromise?: Promise<void>;
  private isReceiving = false;

  /** @param resolveClient Answers the shared Redis client; defaults to the redis interface's. */
  constructor(
    private readonly resolveClient: () => Promise<RedisClient> = getSharedClient,
  ) {}

  private async ensureInit(): Promise<void> {
    this.initPromise ??= this.initialize().catch((error: unknown) => {
      this.initPromise = undefined;
      throw error;
    });
    await this.initPromise;
  }

  private async initialize(): Promise<void> {
    const client = await this.resolveClient();
    this.publisher = client;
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
      fireAndForget(
        this.startReceiving(subscriber),
        "redis broker resubscription",
      ),
    );
    this.heartbeat = setInterval(() => {
      subscriber.ping().catch(() => undefined);
    }, SUBSCRIBER_HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  private async startReceiving(subscriber: RedisClient): Promise<void> {
    await subscriber.subscribe(REDIS_CHANNEL);
    this.local.restartHistory();
    this.isReceiving = true;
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
    await this.ensureInit();
    if (!this.publisher) return;
    await this.publisher.publish(REDIS_CHANNEL, JSON.stringify(event));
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
    return buildKvStore(
      () => this.ensureInit(),
      () => this.publisher,
    );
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
