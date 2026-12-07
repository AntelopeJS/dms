import { z } from "zod";
import { JsonValueSchema } from "../json";
import {
  DATASET_PROCESS_BYTE_BUDGET,
  DATASET_PROCESS_ROW_BUDGET,
  DATASET_SESSION_BYTE_CAP,
  DATASET_SESSION_IDLE_MS,
  DATASET_SESSION_LIMIT,
  DATASET_SESSION_ROW_CAP,
  RESERVED_DATASET_NAMES,
} from "./constants";

/** One row as a table's list route answers it. */
export const DataRowSchema = z.record(z.string(), JsonValueSchema);
export type DataRow = z.infer<typeof DataRowSchema>;

const OBJECT_MEMBERS: ReadonlySet<string> = new Set(
  Object.getOwnPropertyNames(Object.prototype),
);
const EMPTY_ARRAY_BYTES = 2;
const SEPARATOR_BYTES = 1;

/**
 * Whether `name` cannot be a dataset's global in the sandbox: a reserved word,
 * `datasets`, a global, or a member every plain object inherits.
 */
export function isReservedDatasetName(name: string): boolean {
  return (
    RESERVED_DATASET_NAMES.has(name) ||
    OBJECT_MEMBERS.has(name) ||
    Object.hasOwn(globalThis, name)
  );
}

/** The query of one page of rows, from `offset`, at most `limit` rows. */
export type RowsQuery = (offset: number, limit: number) => URLSearchParams;

/**
 * Where a dataset's rows were read from, so the member's access to them can be
 * checked again before a script reads them.
 */
export interface DatasetSource {
  page: string;
  table: string;
  query: RowsQuery;
  /** The fields its rows hold, which must all still be readable by AI. */
  fields: readonly string[];
}

/** Rows and bytes of JSON, as a cap, a budget, or what datasets hold. */
export interface DatasetSize {
  rows: number;
  bytes: number;
}

interface PooledDataset {
  owner: SessionDatasets;
  name: string;
  source: DatasetSource;
  /** The rows as one JSON array, as the sandbox reads them. */
  json: string;
  size: DatasetSize;
}

/**
 * Every session's datasets together, held to one budget of rows and bytes for
 * the whole process: loading past it evicts the datasets used least recently,
 * whichever session holds them.
 */
export interface DatasetPool {
  budget: DatasetSize;
  /** Least recently used first. */
  entries: PooledDataset[];
  /** The rows and bytes held across every session. */
  held(): DatasetSize;
}

function sizeOf(entries: readonly PooledDataset[]): DatasetSize {
  let rows = 0;
  let bytes = 0;
  for (const entry of entries) {
    rows += entry.size.rows;
    bytes += entry.size.bytes;
  }
  return { rows, bytes };
}

export function createDatasetPool(
  budget: DatasetSize = {
    rows: DATASET_PROCESS_ROW_BUDGET,
    bytes: DATASET_PROCESS_BYTE_BUDGET,
  },
): DatasetPool {
  const state: DatasetPool = {
    budget,
    entries: [],
    held: () => sizeOf(state.entries),
  };
  return state;
}

/**
 * One MCP session's loaded datasets. Together they never hold more rows or
 * bytes than the session's cap, and the pool may evict them to stay within the
 * process's budget; an evicted dataset is named until it is loaded again.
 */
export interface SessionDatasets {
  /** The rows and bytes a dataset named `name` may hold, were it loaded again. */
  room(name: string): DatasetSize;
  /**
   * Stores `rows`, read from `source`, under `name`, cut to the room left;
   * returns how many it kept.
   */
  put(name: string, rows: readonly DataRow[], source: DatasetSource): number;
  /** Each dataset still held as one JSON array, marked as just used. */
  all(): ReadonlyMap<string, string>;
  /** Where each dataset still held was read from. */
  sources(): ReadonlyMap<string, DatasetSource>;
  /** Drops the datasets named, without naming them as evicted. */
  drop(names: readonly string[]): void;
  /** Datasets evicted since they were loaded. */
  evicted(): string[];
  /** Whether the session holds any dataset. */
  holdsAny(): boolean;
  /** Drops every dataset the session holds. */
  clear(): void;
  /** Drops every dataset the session holds and names them as evicted. */
  expire(): void;
}

function overBudget(
  held: DatasetSize,
  added: DatasetSize,
  budget: DatasetSize,
) {
  return (
    held.rows + added.rows > budget.rows ||
    held.bytes + added.bytes > budget.bytes
  );
}

function evictFor(
  state: DatasetPool,
  added: DatasetSize,
  keep: PooledDataset,
): void {
  while (overBudget(state.held(), added, state.budget)) {
    const index = state.entries.findIndex((entry) => entry !== keep);
    if (index === -1) return;
    const [gone] = state.entries.splice(index, 1);
    gone?.owner.evicted().push(gone.name);
  }
}

/** Rows as one JSON array, and the rows and bytes it holds. */
interface SerializedRows {
  json: string;
  size: DatasetSize;
}

/** The rows that fit `room`, in order, as one JSON array. */
function serialized(
  rows: readonly DataRow[],
  room: DatasetSize,
): SerializedRows {
  const parts: string[] = [];
  let bytes = EMPTY_ARRAY_BYTES;
  for (const row of rows) {
    if (parts.length >= room.rows) break;
    const text = JSON.stringify(row);
    const added =
      Buffer.byteLength(text) + (parts.length > 0 ? SEPARATOR_BYTES : 0);
    if (bytes + added > room.bytes) break;
    parts.push(text);
    bytes += added;
  }
  return {
    json: `[${parts.join(",")}]`,
    size: { rows: parts.length, bytes },
  };
}

export function createSessionDatasets(
  pool: DatasetPool,
  cap: DatasetSize = {
    rows: DATASET_SESSION_ROW_CAP,
    bytes: DATASET_SESSION_BYTE_CAP,
  },
): SessionDatasets {
  const evicted: string[] = [];
  const mine = () => pool.entries.filter((entry) => entry.owner === datasets);
  const drop = () => {
    pool.entries = pool.entries.filter((entry) => entry.owner !== datasets);
  };
  const datasets: SessionDatasets = {
    room(name) {
      const held = sizeOf(mine().filter((entry) => entry.name !== name));
      return {
        rows: Math.max(0, cap.rows - held.rows),
        bytes: Math.max(0, cap.bytes - held.bytes),
      };
    },
    put(name, rows, source) {
      const { json, size } = serialized(rows, datasets.room(name));
      pool.entries = pool.entries.filter(
        (entry) => entry.owner !== datasets || entry.name !== name,
      );
      const entry: PooledDataset = {
        owner: datasets,
        name,
        source,
        json,
        size,
      };
      evictFor(pool, size, entry);
      pool.entries.push(entry);
      evicted.splice(0, evicted.length, ...evicted.filter((n) => n !== name));
      return size.rows;
    },
    all() {
      const held = mine();
      pool.entries = [
        ...pool.entries.filter((entry) => entry.owner !== datasets),
        ...held,
      ];
      return new Map(held.map((entry) => [entry.name, entry.json]));
    },
    sources: () => new Map(mine().map((entry) => [entry.name, entry.source])),
    drop(names) {
      pool.entries = pool.entries.filter(
        (entry) => entry.owner !== datasets || !names.includes(entry.name),
      );
    },
    evicted: () => evicted,
    holdsAny: () => pool.entries.some((entry) => entry.owner === datasets),
    clear() {
      drop();
      evicted.length = 0;
    },
    expire() {
      const names = mine().map((entry) => entry.name);
      drop();
      evicted.push(...names.filter((name) => !evicted.includes(name)));
    },
  };
  return datasets;
}

/**
 * The datasets of every MCP session, kept apart by session and bounded
 * together. A session unused for its idle time loses its datasets, which it
 * names as evicted.
 */
export interface DatasetRegistry {
  of(sessionKey: string): SessionDatasets;
  /** Drops the datasets of every session unused for the idle time. */
  sweep(): void;
}

/** How a registry bounds its sessions, and the clock it reads their idle time on. */
export interface DatasetRegistryOptions {
  pool?: DatasetPool;
  sessionLimit?: number;
  idleMs?: number;
  now?: () => number;
}

interface TrackedSession {
  datasets: SessionDatasets;
  usedAt: number;
}

export function createDatasetRegistry({
  pool = createDatasetPool(),
  sessionLimit = DATASET_SESSION_LIMIT,
  idleMs = DATASET_SESSION_IDLE_MS,
  now = Date.now,
}: DatasetRegistryOptions = {}): DatasetRegistry {
  const sessions = new Map<string, TrackedSession>();
  let timer: NodeJS.Timeout | undefined;
  const sweep = () => {
    const cutoff = now() - idleMs;
    for (const session of sessions.values()) {
      if (session.usedAt <= cutoff) session.datasets.expire();
    }
    if (
      timer !== undefined &&
      ![...sessions.values()].some((s) => s.datasets.holdsAny())
    ) {
      clearInterval(timer);
      timer = undefined;
    }
  };
  const watch = () => {
    timer ??= setInterval(sweep, idleMs).unref();
  };
  return {
    sweep,
    of(sessionKey) {
      sweep();
      const existing = sessions.get(sessionKey);
      const tracked = existing ?? {
        datasets: createSessionDatasets(pool),
        usedAt: now(),
      };
      tracked.usedAt = now();
      sessions.delete(sessionKey);
      sessions.set(sessionKey, tracked);
      watch();
      if (existing !== undefined) return tracked.datasets;
      for (const [key, oldest] of sessions) {
        if (sessions.size <= sessionLimit) break;
        oldest.datasets.clear();
        sessions.delete(key);
      }
      return tracked.datasets;
    },
  };
}
