import { EventEmitter } from "node:events";
import { Logging } from "@antelopejs/interface-core/logging";
import type { RealtimeMessage } from "@antelopejs/interface-dms/realtime";

const NO_LISTENER_LIMIT = 0;

export interface RealtimeEvent {
  topic: string;
  type: string;
  payload?: RealtimeMessage["payload"];
  actorId?: string;
  /** The tenant the event is about; absent on an event for every tenant. */
  tenantId?: string;
  ts: number;
}

/**
 * The topic a broker publishes on, on its own server only, once it receives
 * again after a gap. What the other servers published during the gap never
 * comes, so a subscriber that pushes state to its tabs reads it again.
 */
export const REALTIME_RESUMED_TOPIC = "dms:realtime:resumed";

/** The view of a session that receives the events of every tenant. */
export const EVERY_TENANT = Symbol("every tenant");

/**
 * The tenants a session receives the events of: those of one tenant (with
 * the global ones), or {@link EVERY_TENANT}.
 */
export type TenantView = string | undefined | typeof EVERY_TENANT;

/**
 * Whether a session viewing `view` receives `event`: a global event reaches
 * every session, a tenant's event the sessions of that tenant and those that
 * view every tenant.
 */
export function isEventForTenant(
  event: { tenantId?: string },
  view: TenantView,
): boolean {
  return (
    view === EVERY_TENANT ||
    event.tenantId === undefined ||
    event.tenantId === view
  );
}

export type RealtimeEventHandler = (event: RealtimeEvent) => void;
export type Unsubscribe = () => void;

export interface KvStore {
  hset(hash: string, field: string, value: string): Promise<void>;
  hget(hash: string, field: string): Promise<string | undefined>;
  hdel(hash: string, fields: string[]): Promise<void>;
  hgetall(hash: string): Promise<Record<string, string>>;
  scan(pattern: string): Promise<string[]>;
  setex(key: string, seconds: number, value: string): Promise<void>;
  del(keys: string[]): Promise<void>;
}

export interface RealtimeBroker {
  publish(event: RealtimeEvent): Promise<void>;
  subscribe(topic: string, handler: RealtimeEventHandler): Unsubscribe;
  unchangedSince(topic: string, view: TenantView): number | undefined;
  getKvStore?(): KvStore | undefined;
  close?(): Promise<void>;
}

const MAX_DATED_CHANGES = 10_000;

class TopicHistory {
  private readonly changedAt = new Map<string, number>();
  private unknownSince = Date.now();

  record({ topic, tenantId }: RealtimeEvent): void {
    this.date(changeKey(topic, tenantId));
    this.date(changeKey(topic, EVERY_TENANT));
  }

  unchangedSince(topic: string, view: TenantView): number {
    return Math.max(
      this.unknownSince,
      this.changedAt.get(changeKey(topic, undefined)) ?? 0,
      this.changedAt.get(changeKey(topic, view)) ?? 0,
    );
  }

  restart(): void {
    this.changedAt.clear();
    this.unknownSince = Date.now();
  }

  private date(key: string): void {
    this.changedAt.delete(key);
    this.changedAt.set(key, Date.now());
    if (this.changedAt.size <= MAX_DATED_CHANGES) return;
    for (const [oldest, at] of this.changedAt) {
      this.changedAt.delete(oldest);
      this.unknownSince = at;
      return;
    }
  }
}

const changeKey = (topic: string, view: TenantView): string =>
  JSON.stringify(view === EVERY_TENANT ? [topic] : [topic, view ?? null]);

export class InMemoryBroker implements RealtimeBroker {
  private readonly emitter = new EventEmitter();
  private readonly history = new TopicHistory();

  constructor() {
    this.emitter.setMaxListeners(NO_LISTENER_LIMIT);
  }

  async publish(event: RealtimeEvent): Promise<void> {
    this.history.record(event);
    for (const handler of this.emitter.listeners(event.topic)) {
      try {
        const result: unknown = handler(event);
        if (result instanceof Promise) {
          result.catch((error: unknown) =>
            Logging.Error("Realtime: subscriber handler rejected", error),
          );
        }
      } catch (error) {
        Logging.Error("Realtime: subscriber handler threw", error);
      }
    }
  }

  subscribe(topic: string, handler: RealtimeEventHandler): Unsubscribe {
    this.emitter.on(topic, handler);
    return () => this.emitter.off(topic, handler);
  }

  unchangedSince(topic: string, view: TenantView): number {
    return this.history.unchangedSince(topic, view);
  }

  restartHistory(): void {
    this.history.restart();
  }

  async close(): Promise<void> {
    this.emitter.removeAllListeners();
  }
}
