/**
 * @typedef {{ property: string, value: string, start: number }} Declaration
 * One CSS property and value pair, with the offset of the value in the file.
 * @typedef {{ text: string, start: number }} ApplyToken
 * One class of an `@apply` line, with its offset in the file.
 */

const PROPERTY = /^(?:--[\w-]+|-?[A-Za-z][\w-]*)$/;
const APPLY = /^@apply\s+/;
const DESCRIPTORS = /^@(?:font-face|property)\b/i;

/**
 * @param {string} text
 * @returns {string} `text` with each comment replaced by as many spaces, which keeps every offset.
 */
function blankComments(text) {
  let quote = "";
  let result = "";
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quote) {
      result += char;
      if (char === "\\") result += text[++index] ?? "";
      else if (char === quote) quote = "";
    } else if (char === "/" && text[index + 1] === "*") {
      const close = text.indexOf("*/", index + 2);
      const end = close < 0 ? text.length : close + 2;
      result += " ".repeat(end - index);
      index = end - 1;
    } else {
      if (char === '"' || char === "'") quote = char;
      result += char;
    }
  }
  return result;
}

/**
 * Reads the declarations and the `@apply` lines of a style attribute, a
 * `<style>` block or a stylesheet. A rule's prelude is dropped and its
 * declarations are read, so a nested rule and an at-rule are read like a flat
 * one. The descriptors of `@font-face` and `@property` are not styles, so
 * they are left out.
 *
 * @param {string} text
 * @param {number} base The offset of `text` in its file.
 * @returns {{ declarations: Declaration[], applies: ApplyToken[] }} What `text` declares.
 */
export function parseStyleText(text, base) {
  const clean = blankComments(text);
  /** @type {Declaration[]} */
  const declarations = [];
  /** @type {ApplyToken[]} */
  const applies = [];
  /**
   * The preludes of the rules the text is inside of.
   *
   * @type {string[]}
   */
  const preludes = [];
  let depth = 0;
  let quote = "";
  let from = 0;

  /**
   * @param {number} to
   */
  const statement = (to) => {
    if (preludes.some((prelude) => DESCRIPTORS.test(prelude))) return;
    const raw = clean.slice(from, to);
    const lead = raw.length - raw.trimStart().length;
    const body = raw.trim();
    const offset = base + from + lead;
    const apply = APPLY.exec(body);
    if (apply) {
      for (const match of body.slice(apply[0].length).matchAll(/\S+/g))
        if (match[0].toLowerCase() !== "!important")
          applies.push({
            text: match[0],
            start: offset + apply[0].length + match.index,
          });
      return;
    }
    const colon = body.indexOf(":");
    if (body.startsWith("@") || colon < 1) return;
    const property = body.slice(0, colon).trim();
    if (!PROPERTY.test(property)) return;
    const written = body.slice(colon + 1);
    const value = written.trim();
    if (value)
      declarations.push({
        property,
        value,
        start:
          offset + colon + 1 + (written.length - written.trimStart().length),
      });
  };

  for (let index = 0; index < clean.length; index++) {
    const char = clean[index];
    if (quote) {
      if (char === "\\") index++;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (char === ";" || char === "}" || char === "{")) {
      if (char === "{") preludes.push(clean.slice(from, index).trim());
      else {
        statement(index);
        if (char === "}") preludes.pop();
      }
      from = index + 1;
    }
  }
  statement(clean.length);
  return { declarations, applies };
}
