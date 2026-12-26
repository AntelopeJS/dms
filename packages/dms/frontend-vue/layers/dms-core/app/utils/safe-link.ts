/**
 * Whether the dashboard follows a link: its scheme, read as the URL standard
 * reads it, is `http`, `https`, `mailto` or `tel`, or it has no scheme and no
 * `{{token}}` before its first `/`, `?` or `#`.
 */
export function isSafeLink(url: string): boolean {
  const read = url.replace(/^[\p{Cc} ]+|[\t\n\r]/gu, "");
  return /^[a-z][\d+.a-z-]*:/i.test(read)
    ? /^(?:https?|mailto|tel):/i.test(read)
    : !/^[^#/?]*\{\{/.test(read);
}
