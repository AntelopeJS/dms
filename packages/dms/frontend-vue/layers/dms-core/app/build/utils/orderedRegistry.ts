export interface OrderedEntry {
  id: string;
  order: number;
}

export function compareByOrder(a: OrderedEntry, b: OrderedEntry): number {
  return a.order - b.order;
}

export function upsertOrderedEntry<T extends OrderedEntry>(
  entries: readonly T[],
  entry: T,
): T[] {
  const existingIndex = entries.findIndex((item) => item.id === entry.id);
  if (existingIndex === -1) return [...entries, entry];

  const next = [...entries];
  next[existingIndex] = entry;
  return next;
}
