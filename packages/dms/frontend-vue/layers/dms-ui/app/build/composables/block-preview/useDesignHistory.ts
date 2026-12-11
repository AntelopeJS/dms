import { computed, shallowRef, watch } from "vue";
import type { DesignChange, DesignPatch } from "../../utils/designSystemEdits";
import { mergedPatch } from "../../utils/designSystemEdits";
import { joinedPhrases } from "../../utils/designSystemLabels";
import type { SummaryPhrase } from "../../utils/mockupVersions";

/** A write the history can take back: the change, what made it, and what undoes it. */
export interface PatchEntry {
  change: DesignChange;
  forward: DesignPatch;
  inverse: DesignPatch;
  /** The phrases the write sent beside its action, which its undo names. */
  phrases?: readonly SummaryPhrase[];
  gesture?: string;
  /** Where it was written: the system read, the only place it is replayed into. */
  target: string;
}

function joinedEntry(first: PatchEntry, next: PatchEntry): PatchEntry {
  return {
    ...next,
    forward: mergedPatch(first.forward, next.forward),
    inverse: mergedPatch(next.inverse, first.inverse),
    phrases: joinedPhrases(first.phrases, next.phrases),
  };
}

/** The undo and redo of the design system's writes, each a change with what made it and what undoes it. */
export type DesignHistory = ReturnType<typeof useDesignHistory>;

/** The history, emptied whenever the system the editor reads changes, so an undo never lands on another system. */
export function useDesignHistory(system: () => string | undefined) {
  const undoStack = shallowRef<readonly PatchEntry[]>([]);
  const redoStack = shallowRef<readonly PatchEntry[]>([]);
  watch(system, (now, before) => {
    if (before === undefined || now === before) return;
    undoStack.value = [];
    redoStack.value = [];
  });
  return {
    canUndo: computed(() => undoStack.value.length > 0),
    canRedo: computed(() => redoStack.value.length > 0),
    lastUndo: () => undoStack.value.at(-1),
    lastRedo: () => redoStack.value.at(-1),
    done: (entry: PatchEntry) => {
      const last = undoStack.value.at(-1);
      const joins =
        last !== undefined &&
        entry.gesture !== undefined &&
        last.gesture === entry.gesture &&
        last.target === entry.target;
      undoStack.value = joins
        ? [...undoStack.value.slice(0, -1), joinedEntry(last, entry)]
        : [...undoStack.value, entry];
      redoStack.value = [];
    },
    undone: (entry: PatchEntry) => {
      undoStack.value = undoStack.value.slice(0, -1);
      redoStack.value = [...redoStack.value, entry];
    },
    redone: (entry: PatchEntry) => {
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
 * Undo and redo of the design history: a change written back or again. An
 * entry is replayed only into the system it was written to: when the editor
 * now writes elsewhere, the history is stale and is dropped; when the target
 * moves while the replay is in flight, it is not recorded.
 */
export function historyMoves(
  history: DesignHistory,
  write: (
    change: DesignChange,
    patch: DesignPatch,
    undone: boolean,
    taken?: readonly SummaryPhrase[],
  ) => Promise<PatchEntry | undefined>,
  queued: (task: () => Promise<void>) => Promise<void>,
  place: () => string,
) {
  const current = (entry: PatchEntry | undefined) => {
    if (entry !== undefined && entry.target !== place()) history.clear();
    return entry?.target === place() ? entry : undefined;
  };
  return {
    undo: () =>
      queued(async () => {
        const entry = current(history.lastUndo());
        if (!entry) return;
        const taken = await write(
          entry.change,
          entry.inverse,
          true,
          entry.phrases,
        );
        if (taken && entry.target === place()) history.undone(entry);
      }),
    redo: () =>
      queued(async () => {
        const entry = current(history.lastRedo());
        if (!entry) return;
        const written = await write(entry.change, entry.forward, false);
        if (written)
          history.redone({
            ...entry,
            inverse: written.inverse,
            phrases: written.phrases,
          });
      }),
  };
}
