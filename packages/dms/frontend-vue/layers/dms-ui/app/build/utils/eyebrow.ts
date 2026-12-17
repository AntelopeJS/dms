/**
 * The class that marks an element as a `label` atom, which the case, letter
 * spacing and weight a design system sets for its labels select.
 */
export const LABEL_MARKER_CLASS = "dms-atom--label";

/**
 * The mono uppercase label of the design (.eyebrow) at its 10.5px size, for
 * the places `DmsEyebrowLabel` cannot go: a theme slot, a `tv()` slot, a table
 * head. It carries the `label` atom's marker. Its colour is the caller's.
 */
export const EYEBROW_CLASS = `${LABEL_MARKER_CLASS} font-label text-2xs font-semibold tracking-widest uppercase`;

/** U+2060: no line break on either side, and no glyph to draw. */
const WORD_JOINER = "⁠";
const INNER_HYPHEN = /(?<=\p{L})-(?=\p{L})/gu;

/**
 * `label` with each hyphenated word kept on one line: a short label that wraps
 * on a phone breaks between words, never as "MOIS-" over "CI".
 */
export function keepHyphenatedWords(label: string): string {
  return label.replace(INNER_HYPHEN, `-${WORD_JOINER}`);
}
