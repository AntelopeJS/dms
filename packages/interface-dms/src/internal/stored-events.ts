import { setTimeout as sleep } from "node:timers/promises";
import {
  GetInterfaceInstances,
  GetResponsibleModule,
  isMissingProviderError,
} from "@antelopejs/interface-core";
import type {
  EventCursor,
  EventPartition,
  EventRollupSelection,
  EventStreamDefinition,
  KeptRollupRow,
  StoredEvent,
} from "@antelopejs/interface-event-store";
import { z } from "zod";
import type { JsonValue } from "../json";

const EVENT_STORE_PACKAGE = "@antelopejs/interface-event-store";
const READABLE_AFTER_MS = 5_000;
const PAGE_SIZE = 1_000;

type EventStore =
  (typeof import("@antelopejs/interface-event-store"))["internal"];

/** @internal */
export interface StoredEventValue {
  location: string;
  value: JsonValue;
}

/** @internal */
export interface TenantStreamEvents {
  stream: string;
  ids: string[];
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

async function readKeptRows(
  store: EventStore,
  selection: EventRollupSelection,
): Promise<KeptRollupRow[]> {
  for (let limit = PAGE_SIZE; ; limit *= 2) {
    const rows = await store.readKeptRows(selection, limit);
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

function cursorAt(event: StoredEvent, timeField: string): EventCursor {
  const time = new Map(Object.entries(event)).get(timeField);
  return { time: z.date().parse(time), id: event._id };
}

async function* readEvents(
  store: EventStore,
  { timeField }: EventStreamDefinition,
  partition: EventPartition,
): AsyncGenerator<StoredEvent> {
  const selection = { ...partition, filter: [] };
  const sort = { field: timeField, direction: "asc" } as const;
  let after: EventCursor | undefined;
  do {
    const page = { sort, after, offset: 0, limit: PAGE_SIZE };
    const events = await store.read(selection, page);
    yield* events;
    const last = events.length === PAGE_SIZE ? events.at(-1) : undefined;
    after = last && cursorAt(last, timeField);
  } while (after);
}

async function* readPartition(
  store: EventStore,
  definition: EventStreamDefinition,
  partition: EventPartition,
): AsyncGenerator<StoredEventValue> {
  const { name, rollups = {} } = definition;
  for await (const event of readEvents(store, definition, partition)) {
    yield { location: name, value: jsonOf(event) };
  }
  for (const rollup of Object.keys(rollups)) {
    const selection = { ...partition, filter: [], rollup };
    for (const { groups } of await readKeptRows(store, selection)) {
      yield { location: `${name}.${rollup}`, value: jsonOf(groups) };
    }
  }
}

/** @internal */
export async function* readStoredEvents(): AsyncGenerator<StoredEventValue> {
  const store = await loadEventStore();
  if (!store) return;
  for (const definition of await declaredStreams(store)) {
    for (const partition of await partitionsOf(store, definition)) {
      yield* readPartition(store, definition, partition);
    }
  }
}

/** @internal */
export async function readTenantEvents(
  tenantId: string,
): Promise<TenantStreamEvents[]> {
  const store = await loadEventStore();
  if (!store) return [];
  const streams: TenantStreamEvents[] = [];
  for (const definition of await declaredStreams(store)) {
    if (definition.scope === "project") continue;
    const stream = definition.name;
    const ids: string[] = [];
    const events = readEvents(store, definition, { stream, tenantId });
    for await (const { _id } of events) ids.push(_id);
    streams.push({ stream, ids });
  }
  return streams;
}

/** @internal */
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

/** @internal */
export async function waitForAppendedEvents(): Promise<void> {
  await sleep(READABLE_AFTER_MS);
}
