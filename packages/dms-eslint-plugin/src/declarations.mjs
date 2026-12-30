/**
 * @typedef {{ property: string, value: string, start: number, block: number, prelude: string }} Declaration
 * One CSS property and value pair, with the offset of the value in the file, the number of its rule block (0 outside any rule, as in a style attribute) and its enclosing rule's prelude.
 * @typedef {{ text: string, start: number, block: number }} ApplyToken
 * One class of an `@apply` line, with its offset in the file and the number of its rule block.
 */

const PROPERTY = /^(?:--[\w-]+|-?[A-Za-z][\w-]*)$/;
const APPLY = /^@apply\s+/;
const DESCRIPTORS = /^@(?:font-face|property)\b/i;
const SCSS_DYNAMIC = /#\{|\$[\w-]/;
/** An unquoted `url(…)`, which holds no comment and no string. */
const BARE_URL = /url\(\s*(?!["'\s])[^)]*\)/iy;

/**
 * @param {string} text
 * @returns {string} `text` with each `#{…}` interpolation, braces balanced, replaced by as many spaces, which keeps every offset and opens no rule.
 */
function blankInterpolations(text) {
  let result = "";
  for (let index = 0; index < text.length; index++) {
    if (text[index] !== "#" || text[index + 1] !== "{") {
      result += text[index];
      continue;
    }
    let depth = 0;
    let end = index + 1;
    for (; end < text.length; end++) {
      if (text[end] === "{") depth++;
      else if (text[end] === "}" && --depth === 0) break;
    }
    result += " ".repeat(Math.min(end, text.length - 1) - index + 1);
    index = end;
  }
  return result;
}

/**
 * @param {string} text
 * @param {boolean} scss Whether `//` starts a comment to the end of the line, outside quotes and an unquoted `url(…)`.
 * @returns {string} `text` with each comment replaced by as many spaces, which keeps every offset.
 */
export function blankComments(text, scss) {
  let quote = "";
  let result = "";
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    BARE_URL.lastIndex = index;
    const url = quote ? undefined : BARE_URL.exec(text)?.[0];
    if (url !== undefined) {
      result += url;
      index += url.length - 1;
    } else if (char === "\\") result += char + (text[++index] ?? "");
    else if (quote) {
      result += char;
      if (char === quote) quote = "";
    } else if (char === "/" && text[index + 1] === "*") {
      const close = text.indexOf("*/", index + 2);
      const end = close < 0 ? text.length : close + 2;
      result += " ".repeat(end - index);
      index = end - 1;
    } else if (scss && char === "/" && text[index + 1] === "/") {
      const newline = text.indexOf("\n", index);
      const end = newline < 0 ? text.length : newline;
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
 * In SCSS, a `//` comment is blanked outside quotes and an unquoted `url(…)`, a `#{…}`
 * interpolation is opaque so its braces open no rule, and a declaration whose
 * property or value holds an interpolation or a `$variable` is not read.
 *
 * @param {string} text
 * @param {number} base The offset of `text` in its file.
 * @param {{ scss?: boolean }} [options]
 * @returns {{ declarations: Declaration[], applies: ApplyToken[] }} What `text` declares.
 */
export function parseStyleText(text, base, { scss = false } = {}) {
  const uncommented = blankComments(text, scss);
  const clean = scss ? blankInterpolations(uncommented) : uncommented;
  /** @type {Declaration[]} */
  const declarations = [];
  /** @type {ApplyToken[]} */
  const applies = [];
  /**
   * The rules the text is inside of, the innermost last: each one's prelude and its block number.
   *
   * @type {{ prelude: string, block: number }[]}
   */
  const rules = [];
  let blockCount = 0;
  let depth = 0;
  let quote = "";
  let from = 0;

  /**
   * @param {number} to
   */
  const statement = (to) => {
    if (rules.some(({ prelude }) => DESCRIPTORS.test(prelude))) return;
    const raw = clean.slice(from, to);
    const lead = raw.length - raw.trimStart().length;
    const body = raw.trim();
    const offset = base + from + lead;
    const block = rules.at(-1)?.block ?? 0;
    const apply = APPLY.exec(body);
    if (apply) {
      for (const match of body.slice(apply[0].length).matchAll(/\S+/g))
        if (match[0].toLowerCase() !== "!important")
          applies.push({
            text: match[0],
            start: offset + apply[0].length + match.index,
            block,
          });
      return;
    }
    const colon = body.indexOf(":");
    if (body.startsWith("@") || colon < 1) return;
    const property = body.slice(0, colon).trim();
    if (!PROPERTY.test(property)) return;
    if (scss && SCSS_DYNAMIC.test(uncommented.slice(from, to))) return;
    const written = body.slice(colon + 1);
    const value = written.trim();
    if (value)
      declarations.push({
        property,
        value,
        start:
          offset + colon + 1 + (written.length - written.trimStart().length),
        block,
        prelude: rules.at(-1)?.prelude ?? "",
      });
  };

  for (let index = 0; index < clean.length; index++) {
    const char = clean[index];
    if (char === "\\") index++;
    else if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (char === ";" || char === "}" || char === "{")) {
      if (char === "{")
        rules.push({
          prelude: clean.slice(from, index).trim(),
          block: ++blockCount,
        });
      else {
        statement(index);
        if (char === "}") rules.pop();
      }
      from = index + 1;
    }
  }
  statement(clean.length);
  return { declarations, applies };
}
