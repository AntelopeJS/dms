import { AsyncLocalStorage } from "node:async_hooks";

const recordedTables = new AsyncLocalStorage<ReadonlySet<string>>();

/**
 * Runs `work` as a write a table view records itself: the write observer
 * leaves the writes `work` makes to `table`, in this call chain, to the table
 * view's own event. Scopes nest; an inner one adds its table to the outer ones.
 *
 * @internal
 */
export function runRecordedByTableView<T>(table: string, work: () => T): T {
  const outer = recordedTables.getStore();
  return recordedTables.run(new Set([...(outer ?? []), table]), work);
}

/**
 * Whether a table view records the writes to `table` the call chain makes.
 *
 * @internal
 */
export function isRecordedByTableView(table: string): boolean {
  return recordedTables.getStore()?.has(table) ?? false;
}
