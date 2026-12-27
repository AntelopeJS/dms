/**
 * Finds the text a parser gives for `node` in the file. A parser turns a CRLF
 * line end into LF, so in a CRLF file the text is looked for, and returned,
 * with the line ends of the file.
 *
 * @param {import("eslint").SourceCode} sourceCode
 * @param {import("./template-types.mjs").Spanned} node
 * @param {string} text
 * @returns {{ text: string, start: number | undefined }} The text as the file writes it and its offset in the file, or `text` with no offset when `node` does not write it as is.
 */
export function writtenText(sourceCode, node, text) {
  const [from, to] = node.range ?? [0, 0];
  const source = sourceCode.text.slice(from, to);
  for (const written of [text, text.replaceAll("\n", "\r\n")]) {
    const offset = source.indexOf(written);
    if (offset >= 0) return { text: written, start: from + offset };
  }
  return { text, start: undefined };
}
