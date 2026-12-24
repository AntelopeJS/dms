/**
 * What a block that writes through a route of its own posts and reads back:
 * its changes, the refusals of some of them by place, the conflicts of the
 * ones that moved meanwhile, and the question the route may ask before it
 * writes. Every such block (a matrix, a calendar) shares this protocol, so one
 * save core in the dashboard serves them all; a block adds its own fields to
 * the request and the response.
 *
 * This module imports types alone, so the dashboard's layer keeps a copy.
 *
 * Copied from interface-dms's `base/block-save.ts` by `pnpm interface-copies`: edit that file.
 *
 * @packageDocumentation
 */
import type { BlockText } from "#dms-core/app/types/composed-text";

/** When a block's changes reach its save route. `staged` keeps them until the user saves. */
export type BlockSaveMode = "immediate" | "staged";

/** `detect`: each change carries what it replaces (`previous`), and the route answers a conflict when that moved meanwhile. `overwrite`: the route writes without checking. */
export type BlockConflictMode = "overwrite" | "detect";

/** The options that a block writing through a save route shares with the other such blocks. */
export interface BlockSaveOptions {
  /** When changes reach the save route: at once (`immediate`, the default) or when the user saves (`staged`). */
  saveMode?: BlockSaveMode;
  /** In `staged` mode, lists the changes, what each replaces and what it writes, before they are written. Defaults to `false`. */
  review?: boolean;
  /** Seconds an Undo stays offered after a change is written. Defaults to 6. `0` offers none. */
  undoSeconds?: number;
  /** Defaults to `overwrite`. */
  conflicts?: BlockConflictMode;
}

/** What a block posts to its save route. A block adds its own fields (the range it shows, its query). */
export interface BlockSaveRequest<Change> {
  /** The answer names a change by its place in this list, from 0. */
  changes: Change[];
  /** The user accepted the route's `confirm` question: the route writes without asking it again. */
  force?: boolean;
  /** The user chose Overwrite on a conflict: the route writes these changes over what moved meanwhile. It still asks its `confirm` question unless `force` is set too. */
  overwrite?: boolean;
  /** The block's conflicts mode. Absent reads as `overwrite`. */
  conflicts?: BlockConflictMode;
}

/** Why the route did not write a change. */
export interface BlockSaveRefusal {
  /** The change, by its place in the request's `changes`. */
  index: number;
  /** The reason told to the user. The block keeps the change as the user made it, to retry or to discard. */
  message: BlockText;
  /** The field the refusal is about: a form shows the message under it. */
  field?: string;
  /** `false`: sending the same change again cannot succeed, so the block offers no Retry. */
  retryable?: boolean;
  /** `notFound`: what the change edits no longer exists, so the block drops the change. */
  code?: "refused" | "notFound";
}

/** A change made over a value that moved since the block read it (`conflicts: "detect"`). */
export interface BlockSaveConflict<Current = unknown> {
  /** The change, by its place in the request's `changes`. */
  index: number;
  /** What the route stores now. Discard shows it. */
  current: Current;
  /** What the user reads about the conflict. Defaults to a text saying that someone else changed it meanwhile. */
  message?: BlockText;
}

/** A question the route asks before it writes. */
export interface BlockSaveConfirm {
  /** Title of the dialog. A route that asks again although the request carries `force` refuses the changes, and this text is the reason shown. */
  title: BlockText;
  /** Text under the title. */
  message?: BlockText;
  /** Label of the button that goes on with the save. Defaults to "Continue". */
  confirmLabel?: BlockText;
}

/**
 * What a save route answers. A `confirm` answer writes nothing: the block asks the user, then posts the same changes again with `force`, or takes them back. A change named in neither `errors` nor `conflicts` counts as written. A non-2xx answer refuses every change of the request. A 4xx gives its reason as a sentence in the `text` of its body: the dashboard reads `message` there as a translation key. A block adds its own fields (the rows or events it wrote).
 */
export interface BlockSaveResponse<Current = unknown> {
  /** The changes the route refused. It wins over `conflicts` for a change named in both. */
  errors?: BlockSaveRefusal[];
  /** The changes made over a value that moved meanwhile. Each waits for the user to choose Overwrite or Discard. */
  conflicts?: BlockSaveConflict<Current>[];
  /** Read first: with it, the block ignores `errors` and `conflicts`. */
  confirm?: BlockSaveConfirm;
  /** A toast after the save, in place of the count of changes saved. */
  message?: BlockText;
  /** The `message` toast stays until the user closes it. */
  messageStays?: boolean;
}
