const MAX_DISPLAYED_COUNT = 99;

/** A badge's count as the bell draws it: the number itself, or `99+` past 99. */
export function formatBadgeCount(count: number): string {
  return count > MAX_DISPLAYED_COUNT
    ? `${MAX_DISPLAYED_COUNT}+`
    : String(count);
}
