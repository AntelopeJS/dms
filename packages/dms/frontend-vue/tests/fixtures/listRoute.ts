interface ListAnswer<Row> {
  results: Row[];
  total: number;
}

/**
 * What a table's `/list` route answers for `rows`, as they are at each call:
 * the rows passing every `is:` filter of the query, from `offset`, at most
 * `limit` of them and never more than `maxPage`, as the route caps it.
 */
export function answerList<Row extends object>(
  rows: readonly Row[],
  query: Readonly<Record<string, string | string[] | number>>,
  maxPage = 100,
): ListAnswer<Row> {
  const filters = Object.entries(query).filter(([key]) =>
    key.startsWith("filter_"),
  );
  const passing = rows.filter((row) => {
    const values = new Map<string, string>(
      Object.entries(row).map(([field, value]) => [field, String(value)]),
    );
    return filters.every(([key, wanted]) =>
      [wanted]
        .flat()
        .every(
          (filter) => filter === `is:${values.get(key.replace("filter_", ""))}`,
        ),
    );
  });
  const offset = Number(query.offset);
  const size = Math.min(Number(query.limit), maxPage);
  return {
    results: passing.slice(offset, offset + size).map((row) => ({ ...row })),
    total: passing.length,
  };
}
