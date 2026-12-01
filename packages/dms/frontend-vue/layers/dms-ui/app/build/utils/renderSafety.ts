/**
 * What a page's data may not make the renderer draw: an element it names
 * instead of a component, an option Vue writes into the page as markup,
 * script or style, a tag that runs code, a CSS value carrying more than one
 * declaration.
 *
 * @packageDocumentation
 */

import type { Component } from "vue";
import {
  isFunction,
  isObject,
} from "../../../../dms-core/app/utils/type-check";

/** DOM properties and attributes that replace an element's content: markup, a document or text. */
const CONTENT_SINKS = new Set([
  "innerhtml",
  "outerhtml",
  "textcontent",
  "innertext",
  "outertext",
  "srcdoc",
]);
/** `.prop` and `^attr`, Vue's shorthands forcing a DOM property or an attribute. */
const FORCED_BINDING = /^[.^]/;
const EVENT_ATTRIBUTE = /^on/i;
/** Vue's listener form: a handler, which JSON page data never holds. */
const LISTENER = /^on[A-Z]/;

/**
 * Whether Vue, binding `key` on the element a component falls through to,
 * writes the value into the page as markup, script or style: a content
 * property, a forced binding, `style` or an event handler attribute such as
 * `onclick`. Attribute names are compared without case, as the browser
 * lowercases them. `onClick` stays allowed: Vue reads it as a listener and
 * drops a value that is not a function.
 */
export function isUnsafeOptionKey(key: string): boolean {
  const name = key.toLowerCase();
  return (
    CONTENT_SINKS.has(name) ||
    name === "style" ||
    FORCED_BINDING.test(key) ||
    (EVENT_ATTRIBUTE.test(key) && !LISTENER.test(key))
  );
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
 * The elements an atom's `as` may render: layout, headings, lists and text,
 * plus the `form` and `button` cards use. None runs a script, embeds a
 * document or loads a resource.
 */
export const SAFE_TAGS = [
  "div",
  "span",
  "p",
  "section",
  "article",
  "aside",
  "header",
  "footer",
  "nav",
  "figure",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "label",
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

/** `0`, or a non-negative number with a unit or `%`: one CSS token, which cannot open a second declaration. */
const CSS_LENGTH = /^(?:0|(?:\d+(?:\.\d+)?|\.\d+)(?:[a-z]+|%))$/i;

/**
 * `value` when it is a CSS length (`0`, `12px`, `1.5rem`, `50%`), else
 * undefined. A style value is written into the server HTML as it is, so a
 * `;` would add declarations of its own.
 */
export function cssLength(value: string | undefined): string | undefined {
  return value !== undefined && CSS_LENGTH.test(value) ? value : undefined;
}

/** `value` when it is a finite, non-negative number, the only `flex-grow` a stack takes. */
export function flexGrow(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}
