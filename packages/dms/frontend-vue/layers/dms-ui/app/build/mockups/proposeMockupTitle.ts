/** The most words a proposed title keeps. */
export const MAX_PROPOSED_TITLE_WORDS = 6;
/** The most characters a proposed title keeps, cut at a word boundary. */
export const MAX_PROPOSED_TITLE_LENGTH = 60;

/** A sentence end: one of these followed by a space or the end of the line. */
const SENTENCE_END = /[.!?;:](?=\s|$)/u;

/**
 * The title a description suggests: its first line with text, cut at the first
 * sentence end, with its whitespace collapsed, held to
 * {@link MAX_PROPOSED_TITLE_WORDS} words and {@link MAX_PROPOSED_TITLE_LENGTH}
 * characters at a word boundary, and its first letter upper-cased. Empty for a
 * blank description.
 */
export function proposeMockupTitle(description: string): string {
  const line = description.split(/\r?\n/u).find((text) => text.trim() !== "");
  if (line === undefined) return "";
  const end = line.search(SENTENCE_END);
  const sentence = end < 0 ? line : line.slice(0, end);
  const kept: string[] = [];
  let length = 0;
  for (const word of sentence.split(/\s+/u).filter(Boolean)) {
    if (kept.length >= MAX_PROPOSED_TITLE_WORDS) break;
    const next = length + (kept.length > 0 ? 1 : 0) + word.length;
    if (next > MAX_PROPOSED_TITLE_LENGTH) {
      if (kept.length === 0)
        kept.push(word.slice(0, MAX_PROPOSED_TITLE_LENGTH));
      break;
    }
    kept.push(word);
    length = next;
  }
  const title = kept.join(" ");
  return title.charAt(0).toLocaleUpperCase() + title.slice(1);
}
