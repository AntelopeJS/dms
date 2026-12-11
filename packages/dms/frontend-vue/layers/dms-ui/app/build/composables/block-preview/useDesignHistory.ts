import { computed, shallowRef, watch } from "vue";
import type { DesignChange, DesignPatch } from "../../utils/designSystemEdits";
import { mergedPatch } from "../../utils/designSystemEdits";
import type { DesignEdits } from "../../utils/designSystem";
import type { DraftActions, DraftEntry } from "./useDesignDraftActions";

/** A write the history can take back: the change, what made it, and what undoes it. */
export interface PatchEntry {
  change: DesignChange;
  forward: DesignPatch;
  inverse: DesignPatch;
  gesture?: string;
  /** Where it was written: the mockup's draft or the system read, the only place it is replayed into. */
  target: string;
}

export type DesignEntry = PatchEntry | DraftEntry;

function joinedEntry(first: PatchEntry, next: PatchEntry): PatchEntry {
  return {
    ...next,
    forward: mergedPatch(first.forward, next.forward),
    inverse: mergedPatch(next.inverse, first.inverse),
  };
}

/** The undo and redo of the design system's writes, each a change with what made it and what undoes it. */
export type DesignHistory = ReturnType<typeof useDesignHistory>;

/**
 * The history, emptied whenever `edits` says the editor writes elsewhere,
 * Direct to Draft or back, and whenever the system the editor reads changes,
 * so an undo never lands on another system.
 */
export function useDesignHistory(
  edits: () => DesignEdits | undefined,
  system: () => string | undefined,
) {
  const undoStack = shallowRef<readonly DesignEntry[]>([]);
  const redoStack = shallowRef<readonly DesignEntry[]>([]);
  watch([edits, system], ([now, nowSystem], [before, beforeSystem]) => {
    const isMoved =
      (before !== undefined && now !== before) ||
      (beforeSystem !== undefined && nowSystem !== beforeSystem);
    if (!isMoved) return;
    undoStack.value = [];
    redoStack.value = [];
  });
  return {
    canUndo: computed(() => undoStack.value.length > 0),
    canRedo: computed(() => redoStack.value.length > 0),
    lastUndo: () => undoStack.value.at(-1),
    lastRedo: () => redoStack.value.at(-1),
    done: (entry: DesignEntry) => {
      const last = undoStack.value.at(-1);
      const joins =
        last !== undefined &&
        "change" in last &&
        "change" in entry &&
        entry.gesture !== undefined &&
        last.gesture === entry.gesture &&
        last.target === entry.target;
      undoStack.value = joins
        ? [...undoStack.value.slice(0, -1), joinedEntry(last, entry)]
        : [...undoStack.value, entry];
      redoStack.value = [];
    },
    undone: (entry: DesignEntry) => {
      undoStack.value = undoStack.value.slice(0, -1);
      redoStack.value = [...redoStack.value, entry];
    },
    redone: (entry: DesignEntry) => {
      redoStack.value = redoStack.value.slice(0, -1);
      undoStack.value = [...undoStack.value, entry];
    },
    clear: () => {
      undoStack.value = [];
      redoStack.value = [];
    },
  };
}

/**
 * Undo and redo of the design history: a change written back or again, the
 * draft restored or applied or discarded again. An entry is replayed only
 * into the target it was written to: when the editor now writes elsewhere,
 * the history is stale and is dropped; when the target moves while the
 * replay is in flight, it is not recorded.
 */
export function historyMoves(
  history: DesignHistory,
  write: (
    change: DesignChange,
    patch: DesignPatch,
    undone: boolean,
  ) => Promise<PatchEntry | undefined>,
  drafts: DraftActions,
  queued: (task: () => Promise<void>) => Promise<void>,
  place: () => string,
) {
  const current = (entry: DesignEntry | undefined) => {
    if (entry !== undefined && entry.target !== place()) history.clear();
    return entry?.target === place() ? entry : undefined;
  };
  return {
    undo: () =>
      queued(async () => {
        const entry = current(history.lastUndo());
        if (!entry) return;
        const taken =
          "draft" in entry
            ? await drafts.draftEntry(entry, true)
            : await write(entry.change, entry.inverse, true);
        if (taken && entry.target === place()) history.undone(entry);
      }),
    redo: () =>
      queued(async () => {
        const entry = current(history.lastRedo());
        if (!entry) return;
        if ("draft" in entry) {
          const taken = await drafts.draftEntry(entry, false);
          if (taken && entry.target === place()) history.redone(entry);
          return;
        }
        const written = await write(entry.change, entry.forward, false);
        if (written) history.redone({ ...entry, inverse: written.inverse });
      }),
  };
}
