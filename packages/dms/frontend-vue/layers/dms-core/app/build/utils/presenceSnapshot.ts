import type { JsonValue } from "../../types/json";
import { isNumber, isString, isUndefined } from "../../utils/type-check";
import { isRecord } from "./record";

/** Someone holding a row, as a topic's snapshot lists it. */
export interface PresenceEntry {
  topic: string;
  rowId: string;
  actor: { id: string; displayName?: string; avatarUrl?: string };
  sessionId: string;
  instanceId: string;
  since: number;
}

interface TopicChange {
  topic: string;
  type: string;
  payload?: { [key: string]: JsonValue };
}

const isOptionalString = (value: unknown): value is string | undefined =>
  isUndefined(value) || isString(value);

/** @internal */
export const isPresenceEntry = (value: unknown): value is PresenceEntry =>
  isRecord(value) &&
  isString(value.topic) &&
  isString(value.rowId) &&
  isRecord(value.actor) &&
  isString(value.actor.id) &&
  isOptionalString(value.actor.displayName) &&
  isOptionalString(value.actor.avatarUrl) &&
  isString(value.sessionId) &&
  isString(value.instanceId) &&
  isNumber(value.since);

/**
 * `entries` once a topic's event is counted in: whoever took a row joins
 * them, whoever left it goes. Any other event leaves them as they are.
 * @internal
 */
export const withPresence = (
  entries: PresenceEntry[],
  { topic, type, payload }: TopicChange,
): PresenceEntry[] => {
  const isAcquired = type === "acquired";
  if (!payload || (!isAcquired && type !== "released")) return entries;
  const others = entries.filter(
    (entry) =>
      entry.rowId !== payload.rowId || entry.sessionId !== payload.sessionId,
  );
  if (!isAcquired) return others;
  const taken: unknown[] = [{ instanceId: "", ...payload, topic }];
  return [...others, ...taken.filter(isPresenceEntry)];
};
