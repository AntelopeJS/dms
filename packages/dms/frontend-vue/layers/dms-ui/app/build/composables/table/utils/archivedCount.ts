type Translate = (
  key: string,
  named: { count: string },
  plural: number,
) => string;

/**
 * The caption count while a table lists its archived rows. The default
 * ("13 archived", "13 aux archives") reads after the caption ("Invoices 13
 * archived") and agrees with no noun; a table view's `archivedCountLabel`
 * names its rows instead: a `$` key receiving `{ count }` and pluralized on
 * it, or a text whose `{count}` is replaced.
 */
export function formatArchivedCount(
  translate: Translate,
  count: number,
  formattedCount: string,
  label?: string,
): string {
  if (!label) {
    return translate(
      "dms.table.archived_count",
      { count: formattedCount },
      count,
    );
  }
  if (label.startsWith("$")) {
    return translate(label.slice(1), { count: formattedCount }, count);
  }
  return label.replaceAll("{count}", formattedCount);
}
