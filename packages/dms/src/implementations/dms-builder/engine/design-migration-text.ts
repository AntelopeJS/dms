import { isTokenComment } from "@csstools/css-tokenizer";
import { cssTokens, type SourceRange } from "./design-migration-css";

const SPACES = /^[\t ]*$/u;

const AT_MOST_ONE_NEWLINE = /^[\t ]*\r?\n?[\t ]*$/u;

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

function leadingComment(text: string, start: number): number | undefined {
  const comment = cssTokens(text).findLast(
    (token) => isTokenComment(token) && token[3] < start,
  );
  return comment !== undefined &&
    AT_MOST_ONE_NEWLINE.test(text.slice(comment[3] + 1, start))
    ? comment[2]
    : undefined;
}

export function rangeWithLeadingComment(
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
