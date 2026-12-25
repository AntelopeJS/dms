/**
 * What a page's data may not make the renderer draw: an element it names
 * instead of a component, an option Vue writes into the page as markup,
 * script or style, a tag that runs code, a CSS value carrying more than one
 * declaration.
 *
 * @packageDocumentation
 */

import type { Component } from "vue";
import type { ComponentInfo } from "../../../../dms-core/app/types/page";
import {
  isFunction,
  isObject,
  isString,
} from "../../../../dms-core/app/utils/type-check";
import { ATOM_ATTRIBUTE } from "../atoms/marker";
import { isPlainObject } from "../composables/unsaved-changes/formValue";

const CONTENT_SINKS = new Set([
  "innerhtml",
  "outerhtml",
  "textcontent",
  "innertext",
  "outertext",
  "srcdoc",
]);
const SUBMIT_URLS = new Set(["action", "formaction"]);
const FORCED_BINDING = /^[.^]/;
const EVENT_ATTRIBUTE = /^on/i;
const LISTENER = /^on[A-Z]/;

/**
 * Whether Vue, binding `key` on the element a component falls through to,
 * writes the value into the page as markup, script or style: a content
 * property, a forced binding, `style`, an event handler attribute such as
 * `onclick`, or the URL a form or a button submits to (`action`,
 * `formaction`), where a `javascript:` URL runs, or an atom's marker
 * (`data-dms-atom`, `data-dms-atom-variant`), which only the atom writes so
 * that the page cannot pass an element off as one. Attribute names are
 * compared without case, as the browser lowercases them. `onClick` stays
 * allowed: Vue reads it as a listener and drops a value that is not a
 * function.
 *
 * `__proto__` is refused too: Vue copies bound props into a new object by
 * assignment, which turns that key into the object's prototype, then binds
 * every key the prototype holds.
 */
export function isUnsafeOptionKey(key: string): boolean {
  const name = key.toLowerCase();
  return (
    key === "__proto__" ||
    CONTENT_SINKS.has(name) ||
    SUBMIT_URLS.has(name) ||
    name === "style" ||
    name.startsWith(ATOM_ATTRIBUTE) ||
    FORCED_BINDING.test(key) ||
    (EVENT_ATTRIBUTE.test(key) && !LISTENER.test(key))
  );
}

/**
 * The options Nuxt UI binds whole onto a part it draws inside a component: a
 * button's avatar, an item's badge, the close button of an alert.
 */
const BOUND_PARTS: ReadonlySet<string> = new Set([
  "avatar",
  "badge",
  "chip",
  "clear",
  "close",
  "content",
  "kbds",
  "popover",
  "toggle",
  "tooltip",
]);
type BoundOptions = NonNullable<ComponentInfo["options"]>;

const LINK_ATTRIBUTES = new Set(["href", "src", "to"]);

/** Whether `key` is `to`, `href` or `src` in another case, which a check of the link's own option misses and the browser reads as it. */
function isMiscasedLink(key: string): boolean {
  const name = key.toLowerCase();
  return name !== key && LINK_ATTRIBUTES.has(name);
}

/** Whether every element an `as` option names is one of the {@link SAFE_TAGS} or an image. */
function isSafeAs(as: Parameters<typeof isString>[0]): boolean {
  if (isString(as)) return as === "img" || isSafeTag(as);
  return isObject(as) && as !== null ? Object.values(as).every(isSafeAs) : true;
}

/** The first key of `options` that {@link isUnsafeOptionKey} refuses, or that writes a link past its check. */
export function unsafeKeyOf(options: BoundOptions): string | undefined {
  return Object.keys(options).find(
    (key) => isUnsafeOptionKey(key) || isMiscasedLink(key),
  );
}

/**
 * The first option bound onto a part of a component, at any depth of
 * `options`, that {@link unsafeKeyOf} refuses, or that names an element a part
 * may not be drawn as.
 */
export function unsafePartKey(options: BoundOptions): string | undefined {
  const seen = new Set<object>();
  const pending: object[] = [options];
  for (let level = pending.pop(); level; level = pending.pop()) {
    if (seen.has(level)) continue;
    seen.add(level);
    for (const [name, value] of Object.entries(level)) {
      if (!Array.isArray(value) && !isPlainObject(value)) continue;
      pending.push(value);
      if (!BOUND_PARTS.has(name)) continue;
      for (const part of [value].flat()) {
        if (!isPlainObject(part)) continue;
        const key =
          unsafeKeyOf(part) ??
          ("as" in part && !isSafeAs(part.as) ? "as" : undefined);
        if (key) return `${name}.${key}`;
      }
    }
  }
  return undefined;
}

/**
 * Whether `value` is a component: code, with a setup or render function.
 * A tag name or a plain object, all JSON page data can hold, is not.
 */
export function isComponentCode(value: unknown): value is Component {
  if (isFunction(value)) return true;
  if (!isObject(value) || value === null) return false;
  return isFunction(value.setup) || isFunction(value.render);
}

/**
 * The elements an atom's `as` may render: the sections, list items,
 * headings and text its callers use, plus the `form` and `button` cards
 * use. None embeds a document or loads a resource, and none runs a script
 * of its own: a form or a button runs one only through the URL it submits
 * to, an option {@link isUnsafeOptionKey} refuses.
 */
export const SAFE_TAGS = [
  "div",
  "span",
  "p",
  "section",
  "article",
  "aside",
  "li",
  "dt",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "form",
  "button",
] as const;

export type SafeTag = (typeof SAFE_TAGS)[number];

const SAFE_TAG_SET: ReadonlySet<string> = new Set(SAFE_TAGS);

function isSafeTag(tag: string | undefined): tag is SafeTag {
  return tag !== undefined && SAFE_TAG_SET.has(tag);
}

/** `tag` when it is one of the {@link SAFE_TAGS}, else `fallback`. */
export function safeTag(tag: string | undefined, fallback: SafeTag): SafeTag {
  return isSafeTag(tag) ? tag : fallback;
}

const CSS_LENGTH = /^(?:0|(?:\d+(?:\.\d+)?|\.\d+)(?:[a-z]+|%))$/i;

const MATH_LENGTH_MAX_CHARACTERS = 256;

const MATH_ARGUMENT_COUNTS: ReadonlyMap<
  string,
  readonly [least: number, most: number]
> = new Map([
  ["calc", [1, 1]],
  ["min", [1, Infinity]],
  ["max", [1, Infinity]],
  ["clamp", [3, 3]],
]);

const MATH_TOKEN =
  /( *)(?:(calc|min|max|clamp)\(|(?:\d+(?:\.\d+)?|\.\d+)([a-z]+|%)?|([-+*/(),]))/iy;

interface MathToken {
  spaced: boolean;
  text: string;
  lengthPower?: number;
}

function mathTokens(value: string): MathToken[] | undefined {
  const tokens: MathToken[] = [];
  MATH_TOKEN.lastIndex = 0;
  while (MATH_TOKEN.lastIndex < value.length) {
    const match = MATH_TOKEN.exec(value);
    if (!match) return undefined;
    const [, spaces, name, unit, symbol] = match;
    const spaced = spaces !== "";
    const text = name ?? symbol;
    tokens.push(
      text
        ? { spaced, text: text.toLowerCase() }
        : { spaced, text: "", lengthPower: unit ? 1 : 0 },
    );
  }
  return tokens;
}

class MathExpression {
  private at = 0;

  constructor(private readonly tokens: readonly MathToken[]) {}

  lengthPower(): number | undefined {
    const power = this.term();
    return this.at === this.tokens.length ? power : undefined;
  }

  private take(...texts: string[]): MathToken | undefined {
    const token = this.tokens[this.at];
    if (!token || !texts.includes(token.text)) return undefined;
    this.at += 1;
    return token;
  }

  private sum(): number | undefined {
    let power = this.product();
    for (
      let sign = this.take("+", "-");
      sign && power !== undefined;
      sign = this.take("+", "-")
    ) {
      const spacedAround = sign.spaced && this.tokens[this.at]?.spaced;
      power = spacedAround && this.product() === power ? power : undefined;
    }
    return power;
  }

  private product(): number | undefined {
    let power = this.term();
    for (
      let operator = this.take("*", "/");
      operator && power !== undefined;
      operator = this.take("*", "/")
    ) {
      const factor = this.term();
      if (factor === undefined || (operator.text === "/" && factor !== 0)) {
        return undefined;
      }
      if (operator.text === "*") power += factor;
    }
    return power;
  }

  private term(): number | undefined {
    const token = this.tokens[this.at];
    this.at += 1;
    if (token?.lengthPower !== undefined) return token.lengthPower;
    if (token?.text === "(") return this.closed(this.sum());
    const counts = token && MATH_ARGUMENT_COUNTS.get(token.text);
    return counts && this.call(counts);
  }

  private call([least, most]: readonly [number, number]): number | undefined {
    const powers = [this.sum()];
    while (this.take(",")) powers.push(this.sum());
    const [power] = powers;
    const counted = powers.length >= least && powers.length <= most;
    return counted && powers.every((each) => each === power)
      ? this.closed(power)
      : undefined;
  }

  private closed(power: number | undefined): number | undefined {
    return this.take(")") ? power : undefined;
  }
}

function isMathLength(value: string): boolean {
  if (value.length > MATH_LENGTH_MAX_CHARACTERS) return false;
  const tokens = mathTokens(value);
  const first = tokens?.[0];
  if (!tokens || !first || first.spaced) return false;
  return (
    MATH_ARGUMENT_COUNTS.has(first.text) &&
    new MathExpression(tokens).lengthPower() === 1
  );
}

/**
 * `value` when it is a CSS length, else undefined: `0`, a number with a unit
 * or `%` (`12px`, `1.5rem`, `50%`), or `calc()`, `min()`, `max()` or `clamp()`
 * over such lengths and unitless numbers, joined by `*`, `/`, and `+` or `-`
 * between spaces, in parentheses or nested (`calc(100vh - 2rem)`). Nothing
 * else: no other function, variable, escape or comment, and 256 characters at
 * most for a function. A style value is written into the server HTML as it
 * is, so a `;` would add declarations of its own.
 */
export function cssLength(value: string | undefined): string | undefined {
  return value !== undefined && (CSS_LENGTH.test(value) || isMathLength(value))
    ? value
    : undefined;
}

/** `value` when it is a finite, non-negative number, the only `flex-grow` a stack takes. */
export function flexGrow(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}
