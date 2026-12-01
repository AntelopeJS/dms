const RUNS = /\d+|\D+/gu;
const DIGITS = /^\d/u;

function compareRuns(left: string, right: string): number {
  if (DIGITS.test(left) && DIGITS.test(right)) {
    const leftNumber = left.replace(/^0+(?=\d)/u, "");
    const rightNumber = right.replace(/^0+(?=\d)/u, "");
    if (leftNumber.length !== rightNumber.length)
      return leftNumber.length - rightNumber.length;
    if (leftNumber !== rightNumber) return leftNumber < rightNumber ? -1 : 1;
  }
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/**
 * Orders names by their text, with runs of digits compared as numbers, so
 * `--color-dms-50` comes before `--color-dms-100`. It reads no locale, so the
 * order is the same on every machine.
 */
export function compareNames(left: string, right: string): number {
  const leftRuns = left.match(RUNS) ?? [];
  const rightRuns = right.match(RUNS) ?? [];
  const shared = Math.min(leftRuns.length, rightRuns.length);
  for (let index = 0; index < shared; index++) {
    const order = compareRuns(leftRuns[index] ?? "", rightRuns[index] ?? "");
    if (order !== 0) return order;
  }
  return leftRuns.length - rightRuns.length;
}
