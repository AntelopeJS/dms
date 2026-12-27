/** The keys of `siblings`, in the mockup's order, that moved: the ones outside the longest run the built page, by `rank`, holds in that order. */
export function movedAmong(
  siblings: readonly string[],
  rank: ReadonlyMap<string, number>,
): ReadonlySet<string> {
  const runs: string[][] = [];
  const rankOf = (key: string | undefined) => rank.get(key ?? "") ?? -1;
  for (const key of siblings) {
    const before = runs
      .filter((run) => rankOf(run.at(-1)) <= rankOf(key))
      .reduce<string[]>((a, b) => (b.length > a.length ? b : a), []);
    runs.push([...before, key]);
  }
  const kept = new Set(
    runs.reduce<string[]>((a, b) => (b.length > a.length ? b : a), []),
  );
  return new Set(siblings.filter((key) => !kept.has(key)));
}
