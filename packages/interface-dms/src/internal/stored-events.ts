import { setTimeout as sleep } from "node:timers/promises";
import {
  GetInterfaceInstances,
  GetResponsibleModule,
  isMissingProviderError,
} from "@antelopejs/interface-core";
import type {
  EventPartition,
  EventStreamDefinition,
  KeptRollupRow,
  StoredEvent,
} from "@antelopejs/interface-event-store";
import { z } from "zod";
import type { JsonValue } from "../json";

const EVENT_STORE_PACKAGE = "@antelopejs/interface-event-store";
const READABLE_AFTER_MS = 5_000;
const FIRST_PAGE = 1_000;

type EventStore =
  (typeof import("@antelopejs/interface-event-store"))["internal"];

/**
 * An event, or the groups of a row a rollup kept after its events went.
 *
 * @internal
 */
export interface StoredEventValue {
  /** `<stream>`, or `<stream>.<rollup>` for a kept row. */
  location: string;
  value: JsonValue;
}

interface ModuleLoadError extends Error {
  code?: string;
}

function isMissingEventStorePackage(error: ModuleLoadError): boolean {
  return (
    error.code === "MODULE_NOT_FOUND" &&
    error.message.includes(`'${EVENT_STORE_PACKAGE}'`)
  );
}

/** The event store's proxies, or `undefined` when the project installs none. */
async function loadEventStore(): Promise<EventStore | undefined> {
  try {
    const { internal } = await import("@antelopejs/interface-event-store");
    return internal;
  } catch (error) {
    if (error instanceof Error && isMissingEventStorePackage(error)) {
      return undefined;
    }
    throw error;
  }
}

/** Every stream the running modules declare: none when no module provides the event store. */
async function declaredStreams(
  store: EventStore,
): Promise<EventStreamDefinition[]> {
  try {
    return await store.listStreams();
  } catch (error) {
    if (isMissingProviderError(error)) return [];
    throw error;
  }
}

/** Every row `read` finds, asked again for twice as many until it returns fewer than asked. */
async function readAll<Row>(
  read: (limit: number) => Promise<Row[]>,
): Promise<Row[]> {
  for (let limit = FIRST_PAGE; ; limit *= 2) {
    const rows = await read(limit);
    if (rows.length < limit) return rows;
  }
}

function jsonOf(value: StoredEvent | KeptRollupRow["groups"]): JsonValue {
  return z.json().parse(JSON.parse(JSON.stringify(value)));
}

async function partitionsOf(
  store: EventStore,
  { name: stream, scope }: EventStreamDefinition,
): Promise<EventPartition[]> {
  if (scope === "project") return [{ stream }];
  const tenantIds = await store.listTenants(stream);
  return tenantIds.map((tenantId) => ({ stream, tenantId }));
}

async function* readPartition(
  store: EventStore,
  { name, timeField, rollups = {} }: EventStreamDefinition,
  partition: EventPartition,
): AsyncGenerator<StoredEventValue> {
  const selection = { ...partition, filter: [] };
  const sort = { field: timeField, direction: "asc" } as const;
  const events = await readAll((limit) =>
    store.read(selection, { sort, offset: 0, limit }),
  );
  for (const event of events) yield { location: name, value: jsonOf(event) };
  for (const rollup of Object.keys(rollups)) {
    const rows = await readAll((limit) =>
      store.readKeptRows({ ...selection, rollup }, limit),
    );
    for (const { groups } of rows) {
      yield { location: `${name}.${rollup}`, value: jsonOf(groups) };
    }
  }
}

/**
 * Every event of every stream the running modules declare, in every workspace,
 * and the groups of every row their rollups kept. Nothing when the project runs
 * no event store.
 *
 * @internal
 */
export async function* readStoredEvents(): AsyncGenerator<StoredEventValue> {
  const store = await loadEventStore();
  if (!store) return;
  for (const definition of await declaredStreams(store)) {
    for (const partition of await partitionsOf(store, definition)) {
      yield* readPartition(store, definition, partition);
    }
  }
}

/**
 * Whether the module whose work is running can append events: it depends on the
 * event store, and a stream is declared. Outside a module's context nothing
 * tells who runs, so a declared stream is enough.
 *
 * @internal
 */
export async function canAppendEvents(): Promise<boolean> {
  if (
    GetResponsibleModule() !== undefined &&
    GetInterfaceInstances(EVENT_STORE_PACKAGE).length === 0
  ) {
    return false;
  }
  const store = await loadEventStore();
  return store !== undefined && (await declaredStreams(store)).length > 0;
}

/**
 * Waits until what was appended before the call is readable, which the event
 * store promises "within a few seconds" and never signals.
 *
 * @internal
 */
export async function waitForAppendedEvents(): Promise<void> {
  await sleep(READABLE_AFTER_MS);
}
