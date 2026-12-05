import { shallowRef } from "vue";
import { detach } from "../detach";

/** Where the row a `lazyLoad` band shows stands. */
export type ExpandedRowLoadState = "loading" | "error" | "ready";

/** One open row as `lazyLoad` read it. */
export interface ExpandedRowDetailEntry<T> {
  state: ExpandedRowLoadState;
  row?: T;
}

/**
 * The rows `lazyLoad` bands show, read by id when they open and kept until
 * `reset`, which the table calls whenever its listed rows reload: a band
 * never lags behind its row. An answer that lands after a reset is dropped.
 */
export function useExpandedRowDetails<T>(
  getRow: (id: string) => Promise<T | undefined>,
) {
  const entries = shallowRef(new Map<string, ExpandedRowDetailEntry<T>>());
  const errorPresenter = useApiErrorPresenter();
  let generation = 0;

  const setEntry = (id: string, entry: ExpandedRowDetailEntry<T>) => {
    entries.value = new Map(entries.value).set(id, entry);
  };

  async function load(id: string): Promise<void> {
    const loadedFor = generation;
    setEntry(id, { state: "loading" });
    let row: T | undefined;
    try {
      row = await getRow(id);
    } catch (error) {
      if (loadedFor !== generation) return;
      errorPresenter.presentError(error, {
        fallbackKey: "dms.table.load_error_title",
      });
      row = undefined;
    }
    if (loadedFor !== generation) return;
    setEntry(id, row ? { state: "ready", row } : { state: "error" });
  }

  function ensure(ids: string[]): void {
    for (const id of ids) {
      if (!entries.value.has(id)) detach(load(id));
    }
  }

  function reset(): void {
    generation += 1;
    entries.value = new Map();
  }

  const entryOf = (id: string): ExpandedRowDetailEntry<T> | undefined =>
    entries.value.get(id);

  return { entryOf, ensure, load, reset };
}
