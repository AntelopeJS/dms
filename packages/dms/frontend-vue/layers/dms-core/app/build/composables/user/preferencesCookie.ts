import { isObject } from "../../../utils/type-check";

/** @internal */
export interface PreferencesTree {
  [key: string]: ReturnType<typeof useDmsCookie>["value"];
}

/** @internal */
export const PREFERENCES_COOKIE_NAME = "dms-preferences";

/**
 * The collections that grow with every place the user visits, holding one
 * entry per table view (`tables.<id>`) or per period selector
 * (`periods.<key>`). Over budget, their least recently written entries are
 * dropped, table states first; the rest of the tree is never evicted.
 * @internal
 */
export const EVICTABLE_COLLECTIONS = ["tables", "periods"];

const BASE64_BLOCK = 4;

/** @internal */
export const isBranch = (value: unknown): value is PreferencesTree =>
  !!value && isObject(value) && !Array.isArray(value);

const toBase64Url = (text: string): string => {
  const binary = Array.from(new TextEncoder().encode(text), (byte) =>
    String.fromCharCode(byte),
  ).join("");
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

const fromBase64Url = (text: string): string => {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const padding = "=".repeat(
    (BASE64_BLOCK - (base64.length % BASE64_BLOCK)) % BASE64_BLOCK,
  );
  const binary = atob(`${base64}${padding}`);
  return new TextDecoder().decode(
    Uint8Array.from(binary, (char) => char.charCodeAt(0)),
  );
};

/**
 * The cookie value of a tree: its JSON in base64url, which costs a third more
 * than the JSON where URI-encoding the JSON itself (what the cookie ref does
 * to any value) costs two thirds more, its quotes and braces escaped.
 * @internal
 */
export const encodePreferencesTree = (tree: PreferencesTree): string =>
  Object.keys(tree).length === 0 ? "" : toBase64Url(JSON.stringify(tree));

/**
 * The tree a cookie value holds; an empty one for a value that is not one
 * (corrupt, cut by the browser), so that it never breaks the page.
 * @internal
 */
export const decodePreferencesTree = (value: string): PreferencesTree => {
  if (!value) return {};
  try {
    const tree: unknown = JSON.parse(fromBase64Url(value));
    return isBranch(tree) ? tree : {};
  } catch {
    return {};
  }
};

/**
 * What the cookie weighs in a request header, name included: the cookie ref
 * writes the JSON of its value, URI-encoded.
 * @internal
 */
export const preferencesCookieBytes = (
  value: ReturnType<typeof useDmsCookie>["value"],
): number =>
  `${PREFERENCES_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(value))}`
    .length;

/**
 * Moves each key of `keys` last in its parent, so that the key order of a
 * branch is the order its children were last written in.
 * @internal
 */
export const markWritten = (tree: PreferencesTree, keys: string[]): void => {
  let current = tree;
  for (const key of keys) {
    if (!Object.hasOwn(current, key)) return;
    const value = current[key];
    Reflect.deleteProperty(current, key);
    current[key] = value;
    if (!isBranch(value)) return;
    current = value;
  }
};

const dropOldestEvictable = (
  tree: PreferencesTree,
  written: string | undefined,
): boolean =>
  EVICTABLE_COLLECTIONS.some((collection) => {
    const branch = tree[collection];
    if (!isBranch(branch)) return false;
    const oldestKey = Object.keys(branch).find(
      (key) => `${collection}.${key}` !== written,
    );
    if (oldestKey === undefined) return false;
    Reflect.deleteProperty(branch, oldestKey);
    if (Object.keys(branch).length === 0) {
      Reflect.deleteProperty(tree, collection);
    }
    return true;
  });

/**
 * Evicts entries of the growing collections, never the one at the path
 * `written`, until the encoded tree weighs at most `maxBytes`. Whether it fits
 * in the end: the rest of the tree alone may not.
 * @internal
 */
export const fitPreferencesBudget = (
  tree: PreferencesTree,
  maxBytes: number,
  written?: string,
): boolean => {
  while (preferencesCookieBytes(encodePreferencesTree(tree)) > maxBytes) {
    if (!dropOldestEvictable(tree, written)) return false;
  }
  return true;
};

/**
 * Writes `value` at `keys`, creating the branches on the way.
 * @internal
 */
export const writeAt = (
  tree: PreferencesTree,
  keys: string[],
  value: PreferencesTree[string],
): void => {
  const lastKey = keys.at(-1);
  if (lastKey === undefined) return;
  let current = tree;
  for (const key of keys.slice(0, -1)) {
    const next = current[key];
    if (isBranch(next)) {
      current = next;
      continue;
    }
    const branch: PreferencesTree = {};
    current[key] = branch;
    current = branch;
  }
  current[lastKey] = value;
};

/**
 * Reads the value at `keys`, `undefined` when a branch is missing.
 * @internal
 */
export const readAt = (
  tree: PreferencesTree,
  keys: string[],
): PreferencesTree[string] => {
  let current: unknown = tree;
  for (const key of keys) {
    if (!current || !isObject(current) || !Object.hasOwn(current, key)) {
      return undefined;
    }
    current = current[key];
  }
  return current;
};
