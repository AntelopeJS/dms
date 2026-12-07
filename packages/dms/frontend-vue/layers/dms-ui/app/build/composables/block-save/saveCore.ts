import { computed, shallowReactive, shallowRef } from "vue";
import type { BlockText } from "#dms-core/app/types/composed-text";
import type {
  BlockSaveConfirm,
  BlockSaveConflict,
  BlockSaveRefusal,
  BlockSaveRequest,
  BlockSaveResponse,
} from "../../../types/block-save.generated";
import { detach } from "../detach";
import { createHolds } from "./saveHolds";
import type {
  ConflictEdit,
  RefusedEdit,
  SaveCore,
  SaveCoreOptions,
  SaveEdit,
  SavingEdit,
} from "./saveTypes";

export * from "./saveTypes";

/** What the user answered for a request: the route's question (`force`), a conflict (`overwrite`). */
interface WriteFlags {
  force?: boolean;
  overwrite?: boolean;
}

/** A change on its way, by the key of its edit. */
interface Sent<C> {
  key: string;
  change: C;
}

/** How the changes of one answer came back. */
interface Outcome<C, Current> {
  written: C[];
  refused: RefusedEdit<C>[];
  gone: SaveEdit<C, Current>[];
  conflicted: ConflictEdit<C, Current>[];
  followUps: C[];
}

/** The text key of what a change queued behind a new item the route gave no address leaves. */
const UNADDRESSED_KEY = "$dms.block_save.unaddressed";

const NO_KEYS: ReadonlySet<string> = new Set();

/** The refusals or the conflicts of an answer, by the place of their change in the request. */
function byIndex<T extends BlockSaveRefusal | BlockSaveConflict>(
  entries: readonly T[] | undefined,
): Map<number, T> {
  return new Map((entries ?? []).map((entry) => [entry.index, entry]));
}

/** The changes of an Undo that the answer names neither refused nor in conflict. */
function writtenOf<C>(
  changes: C[],
  response: Partial<BlockSaveResponse>,
): C[] {
  const unwritten = new Set([
    ...(response.errors ?? []).map((error) => error.index),
    ...(response.conflicts ?? []).map((conflict) => conflict.index),
  ]);
  return changes.filter((_change, index) => !unwritten.has(index));
}

const isRetryable = <C, Current>(edit: SaveEdit<C, Current>): boolean =>
  edit.status === "refused" && edit.retryable;

const isSendable = <C, Current>(edit: SaveEdit<C, Current>): boolean =>
  edit.status === "staged" || isRetryable(edit);

const savingEdit = <C>(
  key: string,
  change: C,
  forced: boolean,
  queued?: C,
): SavingEdit<C> => ({
  key,
  change,
  status: "saving",
  forced,
  ...(queued !== undefined && { queued }),
});

class SaveEngine<C, Current, R extends BlockSaveResponse<Current>> {
  private readonly map = shallowReactive(
    new Map<string, SaveEdit<C, Current>>(),
  );
  private readonly holds = createHolds();
  private readonly undoing = shallowRef(0);

  readonly edits = computed(() => [...this.map.values()]);
  readonly count = computed(() => this.map.size);
  readonly isSaving = computed(() =>
    this.edits.value.some((edit) => edit.status === "saving"),
  );
  readonly isUndoing = computed(() => this.undoing.value > 0);
  readonly sendable = computed(() => this.edits.value.filter(isSendable));
  readonly hasUnsaved = computed(() =>
    this.edits.value.some(
      (edit) => edit.status !== "saving" || edit.queued !== undefined,
    ),
  );

  constructor(private readonly options: SaveCoreOptions<C, Current, R>) {}

  editOf(key: string): SaveEdit<C, Current> | undefined {
    return this.map.get(key);
  }

  record(...changes: C[]): Promise<boolean> {
    return this.recordChanges(changes);
  }

  /** The edit of a key while its write runs. */
  private savingAt(key: string): SavingEdit<C> | undefined {
    const edit = this.map.get(key);
    return edit?.status === "saving" ? edit : undefined;
  }

  /** The change of an edit with the one queued behind it merged in; `null` when nothing is left to write. */
  private joined(edit: SavingEdit<C>): C | null {
    return edit.queued === undefined
      ? edit.change
      : this.options.merge(edit.change, edit.queued);
  }

  /** Merges a change into the edit of its key; returns the key. */
  private apply(change: C): string {
    const key = this.options.keyOf(change);
    const existing = this.map.get(key);
    if (existing?.status === "saving") {
      const queued =
        existing.queued === undefined
          ? change
          : this.options.merge(existing.queued, change);
      this.map.set(
        key,
        savingEdit(key, existing.change, existing.forced, queued ?? undefined),
      );
    } else if (existing?.status === "conflict") {
      const merged = this.options.merge(existing.change, change) ?? change;
      this.map.set(key, { ...existing, change: merged });
    } else {
      const merged = this.options.merge(existing?.change, change);
      if (merged === null) this.map.delete(key);
      else this.map.set(key, { key, change: merged, status: "staged" });
    }
    return key;
  }

  /**
   * Records changes, merging each into the edit of its key; in immediate
   * mode the staged edits of those keys go in one request. `owned` keys
   * belong to the write that is finishing.
   */
  private recordChanges(
    changes: C[],
    owned: ReadonlySet<string> = NO_KEYS,
  ): Promise<boolean> {
    const keys = [...new Set(changes.map((change) => this.apply(change)))];
    if (this.options.mode() !== "immediate") return Promise.resolve(true);
    const staged = keys.filter((key) => this.map.get(key)?.status === "staged");
    const waiting = staged.filter(
      (key) => !owned.has(key) && this.holds.has(key),
    );
    const going = staged.filter((key) => !waiting.includes(key));
    return Promise.all([
      this.sendWhenFree(going, () => this.stagedBatch(going), {}, owned),
      this.sendWhenFree(waiting, () => this.stagedBatch(waiting), {}),
    ]).then((results) => results.every(Boolean));
  }

  /** The changes of `keys` that are staged now. */
  private stagedBatch(keys: string[]): Sent<C>[] {
    return keys.flatMap((key) => {
      const edit = this.map.get(key);
      return edit?.status === "staged" ? [{ key, change: edit.change }] : [];
    });
  }

  /**
   * Writes what `pick` names once no write holds `keys` (an Undo, a write
   * running), picking again then, for the edits may have moved meanwhile.
   */
  private sendWhenFree(
    keys: string[],
    pick: () => Sent<C>[],
    flags: WriteFlags,
    owned: ReadonlySet<string> = NO_KEYS,
  ): Promise<boolean> {
    const running = keys.filter(
      (key) => !owned.has(key) && this.holds.has(key),
    );
    if (running.length)
      return this.holds
        .settled(running)
        .then(() => this.sendWhenFree(keys, pick, flags, owned));
    const batch = pick();
    return batch.length ? this.write(batch, flags) : Promise.resolve(true);
  }

  /** Writes a batch holding its keys until it settled, through the question of the route and the follow-up writes. */
  private async write(batch: Sent<C>[], flags: WriteFlags): Promise<boolean> {
    const release = this.holds.hold(batch.map((sent) => sent.key));
    try {
      return await this.post(batch, flags);
    } finally {
      release();
    }
  }

  /** Marks the edits of a batch as being written, a change made meanwhile kept. */
  private markSaving(batch: Sent<C>[], flags: WriteFlags): void {
    for (const { key } of batch) {
      const edit = this.map.get(key);
      if (!edit) continue;
      const queued = edit.status === "saving" ? edit.queued : undefined;
      this.map.set(
        key,
        savingEdit(key, edit.change, flags.force === true, queued),
      );
    }
  }

  /** Posts a batch and settles what the answer says of each change. */
  private async post(batch: Sent<C>[], flags: WriteFlags): Promise<boolean> {
    this.markSaving(batch, flags);
    const request: BlockSaveRequest<C> = {
      changes: batch.map((sent) => sent.change),
      ...(flags.force && { force: true }),
      ...(flags.overwrite && { overwrite: true }),
    };
    let response: Partial<R>;
    try {
      response = (await this.options.send(request)) ?? {};
    } catch (error) {
      this.refuseAll(batch, this.options.describeError(error));
      return false;
    }
    if (response.confirm)
      return this.answerConfirm(batch, response.confirm, flags);
    return this.settle(batch, response, flags);
  }

  /** The route asked a question: asked once, then the same changes go again with `force`, or go back. */
  private async answerConfirm(
    batch: Sent<C>[],
    question: BlockSaveConfirm,
    flags: WriteFlags,
  ): Promise<boolean> {
    if (flags.force) {
      this.refuseAll(batch, question.title);
      return false;
    }
    if (await this.options.confirm(question))
      return this.post(batch, { ...flags, force: true });
    this.decline(batch);
    return false;
  }

  /** The user declined the question: immediate edits are dropped, each queued change going on its own through `afterDeclined`; staged ones are put back. */
  private decline(batch: Sent<C>[]): void {
    const isImmediate = this.options.mode() === "immediate";
    const queued: C[] = [];
    for (const { key } of batch) {
      const edit = this.savingAt(key);
      if (!edit) continue;
      const change = isImmediate ? null : this.joined(edit);
      if (change === null) this.map.delete(key);
      else this.map.set(key, { key, change, status: "staged" });
      const next =
        isImmediate && edit.queued !== undefined
          ? (this.options.afterDeclined?.(edit.queued, edit.change) ?? null)
          : null;
      if (next !== null) queued.push(next);
    }
    this.recordFollowUps(queued, batch);
    this.options.onDeclined?.();
  }

  /** Records the changes queued behind a write that settled, before its keys are released. */
  private recordFollowUps(changes: C[], batch: Sent<C>[]): void {
    if (!changes.length) return;
    const owned = new Set(batch.map((sent) => sent.key));
    detach(this.recordChanges(changes, owned));
  }

  /** Changes refused as a whole: each edit is told, its queued change joined to it. */
  private refuseAll(batch: Sent<C>[], message: BlockText): void {
    const refused: RefusedEdit<C>[] = [];
    for (const { key } of batch) {
      const edit = this.savingAt(key);
      const result = edit && this.refuse(edit, message, undefined, true);
      if (result) refused.push(result);
    }
    if (refused.length) this.options.onRefused?.(refused);
  }

  /** An edit the route refused: kept drawn as the user put it, its queued change joined; `null` when nothing is left to write. */
  private refuse(
    edit: SavingEdit<C>,
    message: BlockText,
    field: string | undefined,
    retryable: boolean,
  ): RefusedEdit<C> | null {
    const change = this.joined(edit);
    if (change === null) {
      this.map.delete(edit.key);
      return null;
    }
    const refused: RefusedEdit<C> = {
      key: edit.key,
      change,
      status: "refused",
      message,
      retryable,
      ...(field !== undefined && { field }),
    };
    this.map.set(edit.key, refused);
    return refused;
  }

  /** Sorts the changes of an answer by their place in the request: gone, refused, conflicting, written. */
  private settle(
    batch: Sent<C>[],
    response: Partial<R>,
    flags: WriteFlags,
  ): boolean {
    const refusals = byIndex(response.errors);
    const conflicts = byIndex(response.conflicts);
    const outcome: Outcome<C, Current> = {
      written: [],
      refused: [],
      gone: [],
      conflicted: [],
      followUps: [],
    };
    batch.forEach((sent, index) => {
      const refusal = refusals.get(index);
      const conflict = conflicts.get(index);
      if (refusal?.code === "notFound") this.settleGone(sent, outcome);
      else if (refusal) this.settleRefused(sent, refusal, outcome);
      else if (conflict) this.settleConflict(sent, conflict, flags, outcome);
      else this.settleWritten(sent, response, outcome);
    });
    const { written, refused, gone, conflicted, followUps } = outcome;
    this.recordFollowUps(followUps, batch);
    if (gone.length) this.options.onGone?.(gone);
    for (const edit of conflicted) this.options.onConflict?.(edit);
    this.options.onAnswer?.(response, written);
    if (written.length) this.options.onSaved?.(written, response);
    if (refused.length) this.options.onRefused?.(refused);
    return written.length === batch.length;
  }

  /** A change of something the route no longer has: dropped with its queued change. */
  private settleGone(sent: Sent<C>, outcome: Outcome<C, Current>): void {
    const edit = this.savingAt(sent.key);
    if (edit) outcome.gone.push(edit);
    this.map.delete(sent.key);
  }

  /** A change the route refused: kept, told. */
  private settleRefused(
    sent: Sent<C>,
    refusal: BlockSaveRefusal,
    outcome: Outcome<C, Current>,
  ): void {
    const edit = this.savingAt(sent.key);
    if (!edit) return;
    const refused = this.refuse(
      edit,
      refusal.message,
      refusal.field,
      refusal.retryable !== false,
    );
    if (refused) outcome.refused.push(refused);
  }

  /** A change made over a value that moved: it waits for Overwrite or Discard, with the user's latest change even when that puts the value back. */
  private settleConflict(
    sent: Sent<C>,
    conflict: BlockSaveConflict<Current>,
    flags: WriteFlags,
    outcome: Outcome<C, Current>,
  ): void {
    const edit = this.savingAt(sent.key);
    if (!edit) return;
    const kept: ConflictEdit<C, Current> = {
      key: sent.key,
      change: this.joined(edit) ?? edit.queued ?? edit.change,
      status: "conflict",
      current: conflict.current,
      forced: flags.force === true,
      ...(conflict.message !== undefined && { message: conflict.message }),
    };
    this.map.set(sent.key, kept);
    outcome.conflicted.push(kept);
  }

  /** A change written: its edit goes; the change queued behind it is addressed as the answer names its target. */
  private settleWritten(
    sent: Sent<C>,
    response: Partial<R>,
    outcome: Outcome<C, Current>,
  ): void {
    const edit = this.savingAt(sent.key);
    outcome.written.push(sent.change);
    this.map.delete(sent.key);
    const queued = edit?.queued;
    if (queued === undefined) return;
    const readdressed = this.options.readdress
      ? this.options.readdress(queued, sent.change, response)
      : queued;
    if (readdressed !== null) {
      outcome.followUps.push(readdressed);
      return;
    }
    outcome.refused.push({
      key: this.options.keyOf(queued),
      change: queued,
      status: "refused",
      message: UNADDRESSED_KEY,
      retryable: false,
    });
  }

  /** The edits of `keys` that `isWanted` still names, as the changes to send. */
  private pickEdits(
    keys: string[],
    isWanted: (edit: SaveEdit<C, Current>) => boolean,
  ): () => Sent<C>[] {
    return () =>
      keys.flatMap((key) => {
        const edit = this.map.get(key);
        return edit && isWanted(edit) ? [{ key, change: edit.change }] : [];
      });
  }

  saveAll(): Promise<boolean> {
    const keys = this.sendable.value.map((edit) => edit.key);
    return this.sendWhenFree(keys, this.pickEdits(keys, isSendable), {});
  }

  retry(...keys: string[]): Promise<boolean> {
    const refused = keys.filter((key) => {
      const edit = this.map.get(key);
      return edit !== undefined && isRetryable(edit);
    });
    if (!refused.length) return Promise.resolve(false);
    return this.sendWhenFree(refused, this.pickEdits(refused, isRetryable), {});
  }

  overwrite(key: string): Promise<boolean> {
    const edit = this.map.get(key);
    if (edit?.status !== "conflict") return Promise.resolve(false);
    const flags: WriteFlags = {
      overwrite: true,
      ...(edit.forced && { force: true }),
    };
    const pick = (): Sent<C>[] => {
      const conflict = this.map.get(key);
      if (conflict?.status !== "conflict") return [];
      const change = this.options.overwrites
        ? this.options.overwrites(conflict.change, conflict.current)
        : conflict.change;
      return [{ key, change }];
    };
    return this.sendWhenFree([key], pick, flags);
  }

  discard(key: string): void {
    const edit = this.map.get(key);
    if (!edit) return;
    if (edit.status === "saving") {
      this.map.set(key, savingEdit(key, edit.change, edit.forced));
      return;
    }
    this.map.delete(key);
    if (edit.status === "conflict")
      this.options.showCurrent?.(edit.current, edit.change);
  }

  discardAll(): void {
    for (const key of this.map.keys()) this.discard(key);
  }

  /** Posts the Undo of a save, the question of the route asked once. */
  private async postUndo(changes: C[], force: boolean): Promise<boolean> {
    const response: Partial<R> =
      (await this.options.send({
        changes,
        ...(force && { force: true }),
      })) ?? {};
    if (response.confirm) {
      if (force || !(await this.options.confirm(response.confirm)))
        return false;
      return this.postUndo(changes, true);
    }
    const written = writtenOf(changes, response);
    this.options.onAnswer?.(response, written);
    return written.length === changes.length;
  }

  async undo(changes: C[]): Promise<boolean> {
    if (!changes.length) return true;
    const keys = [
      ...new Set(changes.map((change) => this.options.keyOf(change))),
    ];
    this.undoing.value += 1;
    try {
      while (keys.some((key) => this.holds.has(key)))
        await this.holds.settled(keys);
      const release = this.holds.hold(keys);
      try {
        return await this.postUndo(changes, false);
      } finally {
        release();
      }
    } catch {
      return false;
    } finally {
      this.undoing.value -= 1;
    }
  }
}

/**
 * The keyed write queue of a block that saves through a route of its own.
 * `immediate` writes each change at once, `staged` keeps them until
 * `saveAll`. A key has one write at a time: a change made while it runs
 * waits, then goes, addressed as the answer names its target. A refused
 * change stays drawn where the user put it, with its message, to retry or
 * discard; a conflict waits for Overwrite or Discard; a `confirm` answer is
 * asked once, then the same changes go again with `force`.
 */
export function createSaveCore<
  C,
  Current = unknown,
  R extends BlockSaveResponse<Current> = BlockSaveResponse<Current>,
>(options: SaveCoreOptions<C, Current, R>): SaveCore<C, Current> {
  const engine = new SaveEngine(options);
  return {
    edits: engine.edits,
    editOf: (key) => engine.editOf(key),
    count: engine.count,
    isSaving: engine.isSaving,
    isUndoing: engine.isUndoing,
    sendable: engine.sendable,
    hasUnsaved: engine.hasUnsaved,
    record: (...changes) => engine.record(...changes),
    saveAll: () => engine.saveAll(),
    retry: (...keys) => engine.retry(...keys),
    overwrite: (key) => engine.overwrite(key),
    discard: (key) => engine.discard(key),
    discardAll: () => engine.discardAll(),
    undo: (changes) => engine.undo(changes),
  };
}
