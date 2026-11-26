import { z } from "zod";
import { JsonValueSchema } from "../json";
import {
  DATASET_PROCESS_ROW_BUDGET,
  DATASET_SESSION_LIMIT,
  DATASET_SESSION_ROW_CAP,
} from "./constants";

/** One row as a table's list route answers it. */
export const DataRowSchema = z.record(z.string(), JsonValueSchema);
export type DataRow = z.infer<typeof DataRowSchema>;

interface PooledDataset {
  owner: SessionDatasets;
  name: string;
  rows: readonly DataRow[];
}

/**
 * Every session's datasets together, held to one row budget for the whole
 * process: loading past it evicts the datasets used least recently, whichever
 * session holds them.
 */
export interface DatasetPool {
  budget: number;
  /** Least recently used first. */
  entries: PooledDataset[];
  /** Rows held across every session. */
  held(): number;
}

export function createDatasetPool(
  budget: number = DATASET_PROCESS_ROW_BUDGET,
): DatasetPool {
  const state: DatasetPool = {
    budget,
    entries: [],
    held: () => state.entries.reduce((sum, e) => sum + e.rows.length, 0),
  };
  return state;
}

/**
 * One MCP session's loaded datasets. Together they never hold more rows than
 * the session's cap, and the pool may evict them to stay within the process's
 * budget; an evicted dataset is named until it is loaded again.
 */
export interface SessionDatasets {
  /** The rows a dataset named `name` may hold, were it loaded again. */
  room(name: string): number;
  /** Stores `rows` under `name`, cut to the room left; returns how many it kept. */
  put(name: string, rows: DataRow[]): number;
  /** The datasets still held, marked as just used. */
  all(): ReadonlyMap<string, readonly DataRow[]>;
  /** Datasets evicted since they were loaded. */
  evicted(): string[];
  /** Drops every dataset the session holds. */
  clear(): void;
}

function evictFor(state: DatasetPool, rows: number, keep: PooledDataset): void {
  while (state.held() + rows > state.budget) {
    const index = state.entries.findIndex((entry) => entry !== keep);
    if (index === -1) return;
    const [gone] = state.entries.splice(index, 1);
    gone?.owner.evicted().push(gone.name);
  }
}

export function createSessionDatasets(
  pool: DatasetPool,
  cap: number = DATASET_SESSION_ROW_CAP,
): SessionDatasets {
  const evicted: string[] = [];
  const mine = () => pool.entries.filter((entry) => entry.owner === datasets);
  const room = (name: string) => {
    const held = mine()
      .filter((entry) => entry.name !== name)
      .reduce((sum, entry) => sum + entry.rows.length, 0);
    return Math.max(0, cap - held);
  };
  const datasets: SessionDatasets = {
    room,
    put(name, rows) {
      const kept = rows.slice(0, room(name));
      pool.entries = pool.entries.filter(
        (entry) => entry.owner !== datasets || entry.name !== name,
      );
      const entry: PooledDataset = { owner: datasets, name, rows: kept };
      evictFor(pool, kept.length, entry);
      pool.entries.push(entry);
      evicted.splice(0, evicted.length, ...evicted.filter((n) => n !== name));
      return kept.length;
    },
    all() {
      const held = mine();
      pool.entries = [
        ...pool.entries.filter((entry) => entry.owner !== datasets),
        ...held,
      ];
      return new Map(held.map((entry) => [entry.name, entry.rows]));
    },
    evicted: () => evicted,
    clear() {
      pool.entries = pool.entries.filter((entry) => entry.owner !== datasets);
      evicted.length = 0;
    },
  };
  return datasets;
}

/** The datasets of every MCP session, kept apart by session and bounded together. */
export interface DatasetRegistry {
  of(sessionKey: string): SessionDatasets;
}

export function createDatasetRegistry(
  pool: DatasetPool = createDatasetPool(),
  sessionLimit: number = DATASET_SESSION_LIMIT,
): DatasetRegistry {
  const sessions = new Map<string, SessionDatasets>();
  return {
    of(sessionKey) {
      const existing = sessions.get(sessionKey);
      if (existing !== undefined) {
        sessions.delete(sessionKey);
        sessions.set(sessionKey, existing);
        return existing;
      }
      const created = createSessionDatasets(pool);
      sessions.set(sessionKey, created);
      for (const [key, oldest] of sessions) {
        if (sessions.size <= sessionLimit) break;
        oldest.clear();
        sessions.delete(key);
      }
      return created;
    },
  };
}
