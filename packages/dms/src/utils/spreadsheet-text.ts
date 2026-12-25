const FORMULA_START = /^'*[=+\-@\t\r\uFF1D\uFF0B\uFF0D\uFF20]/;
const SIGNED_NUMBER = /^[+-][\d .()-]+$/;

/**
 * A text as a CSV cell holds it: a spreadsheet reads one that starts like a
 * formula as the text it is, for the apostrophe before it. A signed
 * amount or a phone number, which holds no name a formula could call or read,
 * stays as it is. {@link textOfSpreadsheetCell} reads the cell back.
 */
export function spreadsheetText(text: string): string {
  return FORMULA_START.test(text) && !SIGNED_NUMBER.test(text)
    ? `'${text}`
    : text;
}

/** The text a CSV cell written by {@link spreadsheetText} stands for. */
export function textOfSpreadsheetCell(cell: string): string {
  return cell.startsWith("'") && FORMULA_START.test(cell)
    ? cell.slice(1)
    : cell;
}
