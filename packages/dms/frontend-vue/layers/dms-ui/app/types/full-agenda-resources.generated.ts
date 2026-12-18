/**
 * The resources of the FullAgenda block's contract (who or what events are
 * planned on, and their groups) and the named slots and scales of its
 * `timeline` view. `full-agenda-types` re-exports them.
 *
 * This module imports types alone, so the dashboard's layer keeps a copy.
 *
 * Copied from interface-dms's `base/full-agenda-resources.ts` by `pnpm interface-copies`: edit that file.
 *
 * @packageDocumentation
 */
import type { BlockText } from "#dms-core/app/types/composed-text";

/**
 * What a column of a `timeline` stands for: an hour, a named slot of the
 * block's `slots`, or a day.
 */
export const AGENDA_TIMELINE_SCALES = ["hour", "slot", "day"] as const;

/** What a column of a `timeline` stands for. See {@link AGENDA_TIMELINE_SCALES}. */
export type AgendaTimelineScale = (typeof AGENDA_TIMELINE_SCALES)[number];

/**
 * A named part of the day ("S1" from 08:00 to 10:00, a "Morning" shift). A
 * `timeline` by `slot` draws a column per slot of each day shown and leaves
 * the time between slots out, so an event that outlasts the day's last slot
 * runs on into the next day's first slots. A drop on it snaps to a slot's
 * start. Time grids draw a line at each slot's start.
 */
export interface AgendaSlot {
  id: string;
  label: BlockText;
  /** A time of day, `HH:MM`. */
  start: string;
  /** A time of day, `HH:MM`, after `start`. */
  end: string;
}

/** A group of resources, a folding header of a `resources` or `timeline` view ("Liège store"). */
export interface AgendaResourceGroup {
  id: string;
  label: BlockText;
  /** A dimmed line beside the label. Defaults to none. */
  description?: BlockText;
  /** The group starts folded. Defaults to `false`. */
  collapsed?: boolean;
}

/**
 * Who or what events are planned on: a person, a room, a vehicle. A column of
 * a `resources` view, a row of a `timeline`. Resources come from the
 * `resources` option, from the response of `fetchUrl`, or from both. The
 * response wins for an id that both declare.
 */
export interface AgendaResource {
  id: string;
  label: BlockText;
  /** A dimmed line under the label ("Manager · 38 h"). Defaults to none. */
  description?: BlockText;
  /** The id of its {@link AgendaResourceGroup}. Defaults to none. */
  group?: string;
  /** `false` makes its events read-only and refuses a drop on it, whatever the block allows. Defaults to `true`. */
  editable?: boolean;
}
