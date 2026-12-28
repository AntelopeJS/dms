import {
  type RealtimeMutationContext,
  type RealtimeMutationEventType,
  type RealtimePresenceContext,
  tableViewPresenceTopic,
  tableViewRowTopic,
} from "@antelopejs/interface-dms/base/table-view";
import { getPresenceTracker, getRealtimeBroker } from "./current";
import { getSessionInfo } from "./sessions";

const PRESENCE_RELEASING_EVENTS: ReadonlySet<RealtimeMutationEventType> =
  new Set(["updated", "deleted"]);

/**
 * Publish a table-view mutation on the table's row topic, and release the
 * presence the actor held in the writing session on the rows it changed.
 * `archived` is set when the mutation archived or restored them.
 */
export async function publishTableViewMutation(
  {
    controllerLocation,
    eventType,
    ids,
    sessionId,
    actor,
    tenantId,
  }: RealtimeMutationContext,
  archived?: boolean,
): Promise<void> {
  await getRealtimeBroker().publish({
    topic: tableViewRowTopic(controllerLocation),
    type: eventType,
    payload: { ids, ...(archived !== undefined && { archived }) },
    actorId: actor?.id,
    tenantId,
    ts: Date.now(),
  });
  if (!sessionId || !actor || !PRESENCE_RELEASING_EVENTS.has(eventType)) return;
  const presenceTopic = tableViewPresenceTopic(controllerLocation);
  const tracker = getPresenceTracker();
  await Promise.all(
    ids.map((id) => tracker.release(sessionId, presenceTopic, id, actor.id)),
  );
}

/**
 * Record that a session holds a row of a table view open. It must be a session
 * of the actor's that this instance serves, whose end releases the row.
 */
export async function acquireTableViewPresence({
  controllerLocation,
  sessionId,
  rowId,
  actor,
  tenantId,
}: RealtimePresenceContext): Promise<void> {
  if (getSessionInfo(sessionId)?.user?._id !== actor.id) return;
  await getPresenceTracker().acquire(
    sessionId,
    tableViewPresenceTopic(controllerLocation),
    rowId,
    { actor, tenantId },
  );
}

/** Whether `topic` says who has a table view's rows open, not what they hold. */
export function isTableViewPresenceTopic(topic: string): boolean {
  return topic.startsWith(tableViewPresenceTopic(""));
}
