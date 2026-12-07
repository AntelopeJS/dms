import type { ComputedRef } from "vue";
import type { BlockText } from "#dms-core/app/types/composed-text";
import type { ApiErrorPresenter } from "#dms-core/app/composables/useApiErrorPresenter";
import type {
  BlockSaveConfirm,
  BlockSaveMode,
  BlockSaveRequest,
  BlockSaveResponse,
} from "../../../types/block-save.generated";

/** Whatever a failed save request threw, as the error presenter reads it. */
export type SaveFailure = Parameters<ApiErrorPresenter["resolveError"]>[0];

/** A change kept for the next save, or put back after a question the user declined. */
export interface StagedEdit<C> {
  key: string;
  change: C;
  status: "staged";
}

/** A change on its way to the route; `queued` is the change made meanwhile. */
export interface SavingEdit<C> {
  key: string;
  change: C;
  status: "saving";
  queued?: C;
  /** The request carries `force`: the user accepted the route's question. */
  forced: boolean;
}

/** A change the route did not write, drawn where the user put it. */
export interface RefusedEdit<C> {
  key: string;
  change: C;
  status: "refused";
  message: BlockText;
  field?: string;
  retryable: boolean;
}

/** A change made over a value that moved meanwhile, waiting for Overwrite or Discard. */
export interface ConflictEdit<C, Current = unknown> {
  key: string;
  change: C;
  status: "conflict";
  message?: BlockText;
  /** What the route stores now. */
  current: Current;
  /** The request that met the conflict carried `force`. */
  forced: boolean;
}

/** A change not written yet, by where it stands. */
export type SaveEdit<C, Current = unknown> =
  StagedEdit<C> | SavingEdit<C> | RefusedEdit<C> | ConflictEdit<C, Current>;

/** How the toasts and the review name an edit. */
export interface BlockSaveLine {
  title: string;
  detail?: string;
  /** What the change replaces, shown struck through. */
  before?: string;
  /** What the change writes. */
  after?: string;
}

/** What a save core needs from its block. */
export interface SaveCoreOptions<
  C,
  Current,
  R extends BlockSaveResponse<Current>,
> {
  /** What one write at a time applies to. Two changes of one key merge. */
  keyOf: (change: C) => string;
  /** `later` merged into `earlier` of the same key (`undefined` for the first change). `null`: nothing is left to write (put back as it was). */
  merge: (earlier: C | undefined, later: C) => C | null;
  mode: () => BlockSaveMode;
  /** Posts to the save route, adding the block's own fields. Rejects on a non-2xx answer. An empty body (`null` or `undefined`) reads as an answer naming no refusal, no conflict and no question. */
  send: (request: BlockSaveRequest<C>) => Promise<R | null | undefined>;
  /** Asks the route's question; resolves whether the user went on. */
  confirm: (question: BlockSaveConfirm) => Promise<boolean>;
  /** The message a request that failed as a whole leaves on each change. */
  describeError: (error: SaveFailure) => BlockText;
  /** The change as it writes over `current` (Overwrite): its `previous` is what it replaces, which an Undo writes back. Default: the change as is. */
  overwrites?: (change: C, current: Current) => C;
  /** The change queued behind a written one, addressed as the answer names its target (a new item's id). `null`: it cannot be sent. Default: as is. */
  readdress?: (queued: C, written: C, response: Partial<R>) => C | null;
  /** The change queued behind one whose question the user declined in immediate mode, sent on its own: its `previous` read from what the route stores (the declined change's `previous`). `null`: it cannot go (it edits an item the declined change would have created). Default: it is dropped with the declined change. */
  afterDeclined?: (queued: C, declined: C) => C | null;
  /** Shows what the route stores (Discard of a conflict). */
  showCurrent?: (current: Current, change: C) => void;
  /** Every answer, with the changes it wrote, in request order. An empty body reads as `{}`. */
  onAnswer?: (response: Partial<R>, written: C[]) => void;
  /** An answer that wrote some changes. */
  onSaved?: (written: C[], response: Partial<R>) => void;
  /** Changes the route refused (or could not take), once each answer is settled. */
  onRefused?: (edits: RefusedEdit<C>[]) => void;
  /** A change the route answered a conflict for. */
  onConflict?: (edit: ConflictEdit<C, Current>) => void;
  /** Changes of things the route no longer has (`notFound`): they are dropped. */
  onGone?: (edits: SaveEdit<C, Current>[]) => void;
  /** The user declined the route's question: nothing was written. */
  onDeclined?: () => void;
}

/** The edits of a block and the ways to write them (see {@link createSaveCore}). */
export interface SaveCore<C, Current = unknown> {
  /** Every change not written yet, in the order made. */
  edits: ComputedRef<SaveEdit<C, Current>[]>;
  editOf: (key: string) => SaveEdit<C, Current> | undefined;
  count: ComputedRef<number>;
  /** A write of the edits is running. */
  isSaving: ComputedRef<boolean>;
  /** An Undo is being written. */
  isUndoing: ComputedRef<boolean>;
  /** What a save writes: the staged edits and the refused ones worth sending again. */
  sendable: ComputedRef<SaveEdit<C, Current>[]>;
  /** Changes the page must not lose: any edit not being written, and one made during a write. */
  hasUnsaved: ComputedRef<boolean>;
  /** Records changes; resolves whether the changes it sent at once were written. It resolves `true` when it sent nothing: in staged mode, and for a change queued behind a running write, whose outcome the callbacks tell. */
  record: (...changes: C[]) => Promise<boolean>;
  /** Writes every sendable edit; conflicts, non-retryable refusals and edits being written stay. */
  saveAll: () => Promise<boolean>;
  /** Writes the refused edits of `keys` again, in one request; a key whose edit is not a retryable refusal now is left out. */
  retry: (...keys: string[]) => Promise<boolean>;
  /** Writes one conflicting edit over what the route stores. */
  overwrite: (key: string) => Promise<boolean>;
  /** Drops an edit; after a conflict, the route's version is shown. */
  discard: (key: string) => void;
  /** Discards every edit. */
  discardAll: () => void;
  /** Writes `changes` apart from the edits (the Undo of a save); resolves whether the route took them all. */
  undo: (changes: C[]) => Promise<boolean>;
}
