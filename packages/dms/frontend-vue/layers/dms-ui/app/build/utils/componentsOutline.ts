/** One row the quick jump offers: a canvas card's id and the name the canvas shows for it. */
export interface OutlineItem {
  id: string;
  label: string;
}

/** Whether `label` contains the trimmed `text`, ignoring case. */
export const matchesText = (label: string, text: string): boolean =>
  label.toLowerCase().includes(text.trim().toLowerCase());

export const JUMP_LIMIT = 12;

/**
 * The rows the quick jump offers for `text`: those whose name holds it, the
 * names that start with it first, then by name; at most {@link JUMP_LIMIT}.
 */
export function jumpResults<Item extends OutlineItem>(
  items: readonly Item[],
  text: string,
): Item[] {
  const wanted = text.trim().toLowerCase();
  const starts = (item: Item) => item.label.toLowerCase().startsWith(wanted);
  return items
    .filter((item) => matchesText(item.label, wanted))
    .sort(
      (a, b) =>
        Number(starts(b)) - Number(starts(a)) || a.label.localeCompare(b.label),
    )
    .slice(0, JUMP_LIMIT);
}
