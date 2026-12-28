import { InterfaceFunction } from "@antelopejs/interface-core";
import { realtimeMutationListeners } from "./internal/realtime-listeners";
const ROW_TOPIC_PREFIX = "tableview:row:";
const PRESENCE_TOPIC_PREFIX = "tableview:presence:";

/** What a write did to the rows; archiving and restoring count as `updated`. */
export type RealtimeMutationEventType = "created" | "updated" | "deleted";

/** A write made through the routes of a table view, as its listeners get it. */
export interface RealtimeMutationContext {
  /** Location of the data controller the rows were written through. */
  controllerLocation: string;
  /** The field `ids` holds the values of, `_id` by default. */
  rowIdKey: string;
  eventType: RealtimeMutationEventType;
  /**
   * The rows the request named, those a row rule refused included. A write
   * that changed no row is not published. Can be empty for `created`.
   */
  ids: string[];
  /**
   * The realtime session of the browser that made the write, from the
   * `x-realtime-session` header. Absent when the request sends none. An update
   * or a deletion ends the presence this session held on the rows.
   */
  sessionId?: string;
  /** The user who made the write. */
  actor?: RealtimePresenceActor;
  /**
   * The tenant the write was made in: the change is published to that
   * tenant's sessions only. Absent on a table of the shared schema
   * (`CORE_SCHEMA_NAME`), whose changes reach every tenant.
   */
  tenantId?: string;
}

/** The user behind a write, or behind a row held open. */
export interface RealtimePresenceActor {
  id: string;
  /** The user's name, or their email when they have none. */
  displayName?: string;
  /** Never set by the routes of a table view. */
  avatarUrl?: string;
}

/** A row a user opened in a table view, as the DMS tracks it. */
export interface RealtimePresenceContext {
  /** Location of the data controller the row was read through. */
  controllerLocation: string;
  /** The field `rowId` holds the value of, `_id` by default. */
  rowIdKey: string;
  /** The realtime session holding the row open. */
  sessionId: string;
  rowId: string;
  actor: RealtimePresenceActor;
  /** The tenant the row is opened in, as on {@link RealtimeMutationContext}. */
  tenantId?: string;
}

/**
 * The topic the row changes of the table view served at `controllerLocation`
 * are published on.
 */
export function tableViewRowTopic(controllerLocation: string): string {
  return `${ROW_TOPIC_PREFIX}${controllerLocation}`;
}

/**
 * The topic the presence on the rows of the table view served at
 * `controllerLocation` is tracked on.
 */
export function tableViewPresenceTopic(controllerLocation: string): string {
  return `${PRESENCE_TOPIC_PREFIX}${controllerLocation}`;
}

/**
 * @internal
 */
export namespace internal {
  /**
   * Delivers a mutation of a table view's rows to the sessions watching it.
   * `archived` tells an archive (`true`) and a restore (`false`), which move
   * rows from one list to another, from the other updates.
   */
  export const PublishMutation =
    InterfaceFunction<
      (context: RealtimeMutationContext, archived?: boolean) => Promise<void>
    >();

  /** Records that a session holds a row of a table view open. */
  export const AcquirePresence =
    InterfaceFunction<(context: RealtimePresenceContext) => Promise<void>>();
}

/** Called after a table view row mutation is published; see `registerRealtimeMutationListener`. */
export type RealtimeMutationListener = (
  context: RealtimeMutationContext,
) => void | Promise<void>;

/**
 * Register an additional realtime-mutation listener. Listeners are additive
 * side observers: they run after the DMS has published the mutation, and their
 * failures are logged, never propagated to the mutating request.
 *
 * The listener belongs to the module generation that registers it and is
 * released when that generation is destroyed, so a reloaded module does not
 * leave its previous listener behind. Registering one already registered is a
 * no-op.
 */
export function registerRealtimeMutationListener(
  listener: RealtimeMutationListener,
): void {
  if (realtimeMutationListeners.has((registered) => registered === listener)) {
    return;
  }
  realtimeMutationListeners.add(listener);
}

/** Drop a listener, for a module that stops listening while it stays loaded. */
export function unregisterRealtimeMutationListener(
  listener: RealtimeMutationListener,
): void {
  realtimeMutationListeners.remove((registered) => registered === listener);
}
