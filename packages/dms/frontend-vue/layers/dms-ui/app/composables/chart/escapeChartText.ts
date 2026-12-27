/**
 * Stored text handed to the chart library for a place it writes as HTML (a
 * legend entry, a tooltip title or series label), with `&`, `<`, `>` and `"`
 * replaced by their entities. The library writes the result into the DOM as
 * HTML, which decodes the entities, so the value shows exactly as stored: an
 * `&` or `<` in a name reads as that character, and markup in it reads as the
 * text it is rather than as elements. Axis labels, which the library draws as
 * SVG text, take the value as it is and are not passed through here.
 */
export function escapeChartText(value: string | number): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
