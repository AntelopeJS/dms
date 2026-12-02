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
import { ATOM_ATTRIBUTE } from "../atoms/marker";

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
