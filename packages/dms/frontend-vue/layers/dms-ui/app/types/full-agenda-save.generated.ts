/**
 * What the FullAgenda block posts to its save route and reads back, on the
 * shared block save protocol (`block-save`): the changes, by kind, and the
 * events the route wrote.
 *
 * This module imports types alone, so the dashboard's layer keeps a copy.
 *
 * Copied from interface-dms's `base/full-agenda-save.ts` by `pnpm interface-copies`: edit that file.
 *
 * @packageDocumentation
 */
import type { BlockSaveRequest, BlockSaveResponse } from "./block-save.generated";
import type { AgendaEvent, AgendaEventData } from "./full-agenda.generated";

/** What a change does to the agenda. */
export const AGENDA_CHANGE_KINDS = [
  "create",
  "update",
  "move",
  "resize",
  "delete",
] as const;

/** What a change does to the agenda. See {@link AGENDA_CHANGE_KINDS}. */
export type AgendaChangeKind = (typeof AGENDA_CHANGE_KINDS)[number];

/**
 * The fields a change sets on an event. An absent field is kept. `null` clears
 * the field, for a place emptied in the form or for an `end` that the event
 * did not have, which Undo puts back. Under `data`, a key set to `null` is
 * cleared.
 */
export interface AgendaEventPatch {
  title?: string;
  start?: string;
  end?: string | null;
  allDay?: boolean;
  calendarId?: string | null;
  /** The resources it is planned on. `[]` plans it on none. */
  resourceIds?: string[];
  location?: string | null;
  description?: string | null;
  data?: AgendaEventData;
}

/** Which part of a recurring event a change applies to. */
export type AgendaRecurringScope = "occurrence" | "series";

/**
 * One change, by its `kind`. `create` adds an event, and `tempId` names it
 * until the route answers. `update` saves the details form. `move` and
 * `resize` follow a drag. `delete` removes an event. `previous` holds the
 * fields as they were before the change. The route compares it with what it
 * stores under `conflicts: "detect"`, and Undo sends it back.
 */
export interface AgendaChange {
  kind: AgendaChangeKind;
  /** The id of the event that the change edits. Absent on `create`. */
  id?: string;
  tempId?: string;
  patch?: AgendaEventPatch;
  previous?: AgendaEventPatch;
  /** On an occurrence of a recurring event: the day of the occurrence's start. */
  occurrence?: string;
  scope?: AgendaRecurringScope;
  /** The `revision` of the event as the user saw it when they made the change. */
  revision?: string;
}

/**
 * What the block posts to `saveUrl`, on the shared block save protocol. `force`
 * means that the user accepted the `confirm` question of the route. `overwrite`
 * means that the user chose Overwrite on a conflict.
 */
export interface AgendaSaveRequest extends BlockSaveRequest<AgendaChange> {
  /** The first day shown, `YYYY-MM-DD`. */
  from: string;
  /** The last day shown, `YYYY-MM-DD`. */
  to: string;
  /** The id of the view shown. */
  view: string;
}

/** An event that the route wrote, with the `tempId` of the change that created it. */
export interface AgendaSavedEvent extends AgendaEvent {
  tempId?: string;
}

/**
 * What `saveUrl` answers, on the shared block save protocol. `errors` hold the
 * refusals, `conflicts` hold the stored event (`current`) of each change that
 * moved meanwhile, and `confirm` holds a question that the route asks before
 * it writes. A change that is neither refused nor in conflict counts as
 * written.
 */
export interface AgendaSaveResponse extends BlockSaveResponse<AgendaEvent> {
  /** The events that the route wrote. They replace the events of the same ids. */
  events?: AgendaSavedEvent[];
  /** The ids of the events that are gone, deleted or removed by the change. */
  removed?: string[];
  /**
   * The data changed beyond the changes sent, as when another user edits an
   * event. The block reads its range again. Defaults to `false`.
   */
  refresh?: boolean;
}
