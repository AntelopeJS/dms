import type { SourceRange } from "./design-migration-css";

const SPACES = /^[\t ]*$/u;

/** The range widened to whole lines on each side where only spaces share the line with it. */
function wholeLines(text: string, { start, end }: SourceRange): SourceRange {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const before = SPACES.test(text.slice(lineStart, start));
  if (end > 0 && text[end - 1] === "\n") {
    return { start: before ? lineStart : start, end };
  }
  const newline = text.indexOf("\n", end);
  const lineEnd = newline < 0 ? text.length : newline;
  const after = SPACES.test(text.slice(end, lineEnd));
  return {
    start: before && after ? lineStart : start,
    end: after ? Math.min(lineEnd + 1, text.length) : end,
  };
}

/** Where the comment that ends right above `start`, with nothing but one line break between, begins. */
function leadingComment(text: string, start: number): number | undefined {
  const above = text.slice(0, start);
  const gap = /\*\/[\t ]*\r?\n?[\t ]*$/u.exec(above);
  if (gap === null) return undefined;
  const opening = above.lastIndexOf("/*", gap.index);
  return opening < 0 ? undefined : opening;
}

/** The range a rule takes in its stylesheet, with the comment right above it, which describes it, and whole lines. */
export function statementRange(
  text: string,
  statement: SourceRange,
): SourceRange {
  const comment = leadingComment(text, statement.start);
  return wholeLines(text, {
    start: comment ?? statement.start,
    end: statement.end,
  });
}

function leadingNewlines(text: string): number {
  return /^\n*/u.exec(text)?.[0].length ?? 0;
}

function trailingNewlines(text: string): number {
  return /\n*$/u.exec(text)?.[0].length ?? 0;
}

/**
 * The text with the ranges taken out, each widened to whole lines where only
 * spaces share its lines. Where a removal leaves two blank lines together,
 * or a blank line at the start, one goes with it; the rest of the text keeps
 * its spacing.
 */
export function removeRanges(
  text: string,
  ranges: readonly SourceRange[],
): string {
  const widened = ranges
    .map((range) => wholeLines(text, range))
    .sort((left, right) => left.start - right.start);
  const segments: string[] = [];
  let position = 0;
  for (const range of widened) {
    if (range.start > position)
      segments.push(text.slice(position, range.start));
    position = Math.max(position, range.end);
  }
  segments.push(text.slice(position));
  const [first = "", ...rest] = segments;
  const initial =
    widened[0]?.start === 0 ? first.slice(leadingNewlines(first)) : first;
  return rest.reduce((joined, segment) => {
    const allowed =
      joined === "" ? 0 : Math.max(0, 2 - trailingNewlines(joined));
    const extra = Math.max(0, leadingNewlines(segment) - allowed);
    return joined + segment.slice(extra);
  }, initial);
}
