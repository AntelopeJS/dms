/**
 * Whether what the user typed confirms a type-to-confirm dialog: the text
 * equal to `confirmText`, both trimmed — ignoring case when asked, in the
 * reader's locale rules (`acme` matches `ACME`).
 */
export function isConfirmTextMatch(
  typed: string,
  confirmText: string,
  isCaseInsensitive = false,
): boolean {
  const text = typed.trim();
  const expected = confirmText.trim();
  if (!isCaseInsensitive) return text === expected;
  return (
    text.localeCompare(expected, undefined, { sensitivity: "accent" }) === 0
  );
}
