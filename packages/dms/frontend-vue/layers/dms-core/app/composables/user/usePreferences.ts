import {
  decodePreferencesTree,
  encodePreferencesTree,
  fitPreferencesBudget,
  isBranch,
  markWritten,
  PREFERENCES_COOKIE_NAME,
  readAt,
  writeAt,
  type PreferencesTree,
} from "../../build/composables/user/preferencesCookie";
import { clearLocalTableEntries } from "../../build/composables/user/tablePreferences";
import { isString } from "../../utils/type-check";
import { isJsonObject } from "../../build/utils/json";
import type { JsonValue } from "../../types/json";

export interface UserPreferences extends PreferencesTree {}

const COOKIE_MAX_AGE_ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * The most the preferences cookie may weigh, name and value together.
 * Browsers drop a cookie over 4 KB, and every request carries it next to the
 * session cookies under the server's 16 KB header limit.
 */
export const MAX_PREFERENCES_COOKIE_BYTES = 3 * 1024;

const toPlain = (value: PreferencesTree[string]): PreferencesTree[string] =>
  value === undefined ? value : JSON.parse(JSON.stringify(value));

const toPlainTree = (tree: PreferencesTree): PreferencesTree => {
  const plain = toPlain(tree);
  return isBranch(plain) ? plain : {};
};

/**
 * The user's preferences, kept in the `dms-preferences` cookie so that a
 * server render reads them too: a tree addressed by dotted paths, stored as
 * base64url JSON. The cookie is bounded by `MAX_PREFERENCES_COOKIE_BYTES`:
 * past it, the table view states, then the remembered periods, written least
 * recently are dropped, and a write that would not fit even then is refused.
 */
export const usePreferences = () => {
  const preferenceCookie = useDmsCookie<string>(PREFERENCES_COOKIE_NAME, {
    default: () => "",
    maxAge: COOKIE_MAX_AGE_ONE_YEAR,
    sameSite: "lax",
    secure: true,
  });

  const tree = computed<UserPreferences>(() =>
    isString(preferenceCookie.value)
      ? decodePreferencesTree(preferenceCookie.value)
      : {},
  );

  const commit = (next: UserPreferences, written?: string): boolean => {
    if (!fitPreferencesBudget(next, MAX_PREFERENCES_COOKIE_BYTES, written)) {
      if (import.meta.env.DEV) {
        console.warn(
          `[DMS] A preference was not saved: the "${PREFERENCES_COOKIE_NAME}" cookie would exceed ${MAX_PREFERENCES_COOKIE_BYTES} bytes.`,
        );
      }
      return false;
    }
    preferenceCookie.value = encodePreferencesTree(next);
    return true;
  };

  const getPreference = <T = unknown>(keyPath: string, defaultValue?: T): T => {
    const value = readAt(tree.value, keyPath.split("."));
    // SAFETY: Holds while the preferences cookie was written by this version and each caller names as T the type its setPreference writes under keyPath: the tree is that cookie decoded, so the value read back has that type or is undefined.
    return (value === undefined ? defaultValue : value) as T;
  };

  const setPreference = (
    keyPath: string,
    value: UserPreferences[string],
  ): void => {
    const keys = keyPath.split(".");
    const next = toPlainTree(tree.value);
    writeAt(next, keys, toPlain(value));
    markWritten(next, keys);
    commit(next, keyPath);
  };

  const removePreference = (keyPath: string): void => {
    const keys = keyPath.split(".");
    const lastKey = keys.pop();
    if (lastKey === undefined) return;
    const next = toPlainTree(tree.value);
    const parent = keys.length === 0 ? next : readAt(next, keys);
    if (!isBranch(parent) || !Object.hasOwn(parent, lastKey)) return;

    Reflect.deleteProperty(parent, lastKey);
    commit(next);
  };

  const updatePreference = <T = unknown>(
    keyPath: string,
    value: Partial<T>,
  ): void => {
    const current = getPreference<JsonValue | undefined>(keyPath);
    const merged = isJsonObject(current)
      ? { ...current, ...value }
      : { ...value };
    setPreference(keyPath, merged);
  };

  const clearAllPreferences = (): void => {
    preferenceCookie.value = "";
    clearLocalTableEntries();
  };

  return {
    preferences: readonly(tree),

    getPreference,
    setPreference,
    updatePreference,
    removePreference,

    clearAllPreferences,
  };
};
