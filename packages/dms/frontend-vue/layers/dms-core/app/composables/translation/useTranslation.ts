import type { NamedValue } from "vue-i18n";
import { isString } from "../../utils/type-check";

const TRANSLATION_KEY_PREFIX = "$";

export type I18nTranslate = (key: string, params: NamedValue) => string;

/**
 * i18n access for DMS app plugins, where `useI18n()` is unavailable: returns
 * the global composer plus an {@link I18nTranslate} bound to it. Inside
 * components prefer `useI18n` / {@link useTranslation}; in a data-type
 * formatter, {@link getAppTranslation}.
 */
export function getPluginI18n() {
  const { $i18n: i18n } = useDmsApp();
  const translate: I18nTranslate = (key, params) => i18n.t(key, params);
  return { i18n, translate };
}

/**
 * Whether a DMS display string is marked as an i18n key, and the key it holds.
 * A value that is not a string (a spec option of the wrong kind) is no key and
 * holds no text.
 */
export function readTranslationKey(value: Parameters<typeof isString>[0]) {
  if (!isString(value)) return { isKey: false, key: "" };
  const isKey = value.startsWith(TRANSLATION_KEY_PREFIX);
  return { isKey, key: isKey ? value.slice(1) : value };
}

/**
 * Resolves a DMS display string: values prefixed with `$` are i18n keys
 * translated through `translate`, anything else is returned verbatim.
 * Use this from contexts without a component instance (e.g. plugins, with
 * `dmsApp.$i18n.t`); inside components prefer {@link useTranslation}.
 */
export function resolveI18nKey(
  translate: I18nTranslate,
  key: Parameters<typeof isString>[0],
  params?: Parameters<I18nTranslate>[1] | null,
): string {
  const marked = readTranslationKey(key);
  if (marked.isKey) {
    return translate(marked.key, params ?? {});
  }

  return marked.key;
}

/**
 * Resolves a message sent back by the API. Backend messages are i18n keys,
 * written either bare (`error.unauthorized`) or with the DMS `$` prefix
 * (`$page.settings.invites.error.not_found`). `translate` echoes the key back
 * when no translation exists in the active locale or its fallbacks: a message
 * marked with `$` then falls back to the bare key, and an unmarked one — which
 * may well be plain prose — is shown as it came in. `params` fill the
 * translation's placeholders (`"At most {max}"` with `{ max: 5000 }`).
 */
export function resolveApiMessage(
  translate: I18nTranslate,
  message: Parameters<typeof isString>[0],
  params?: Parameters<I18nTranslate>[1] | null,
): string {
  const text = isString(message) ? message : String(message);
  const marked = readTranslationKey(text);
  const translated = translate(marked.key, params ?? {});

  if (translated !== marked.key) return translated;
  return marked.isKey ? marked.key : text;
}

/**
 * {@link resolveI18nKey} for optional display strings: returns `undefined` when
 * the value is empty or when a `$` key has no translation. vue-i18n falls back
 * to the bare key path, which callers that index or render the result must not
 * mistake for real text.
 */
export function resolveOptionalI18nKey(
  translate: I18nTranslate,
  key: Parameters<typeof isString>[0],
  params?: Parameters<I18nTranslate>[1] | null,
): string | undefined {
  if (!isString(key) || key === "") {
    return undefined;
  }

  const resolved = resolveI18nKey(translate, key, params);
  const isUntranslatedKey =
    key.startsWith(TRANSLATION_KEY_PREFIX) &&
    resolved === key.slice(TRANSLATION_KEY_PREFIX.length);

  return isUntranslatedKey ? undefined : resolved;
}

type ComposerTranslate = ReturnType<typeof useI18n>["t"];

function translationOf(t: ComposerTranslate) {
  function processI18n(
    key: string,
    params?: Parameters<I18nTranslate>[1] | null,
  ) {
    return resolveI18nKey(t, key, params);
  }

  function processApiMessage(
    message: Parameters<typeof resolveApiMessage>[1],
    params?: Parameters<I18nTranslate>[1] | null,
  ) {
    return resolveApiMessage(t, message, params);
  }

  return {
    processI18n,
    processApiMessage,
  };
}

export const useTranslation = () => translationOf(useI18n().t);

/**
 * {@link useTranslation} for code that runs wherever a value is drawn — a
 * data-type formatter, a render function, a `computed` read by a watcher, an
 * export — with no component setup active, where `useI18n()` throws. It reads
 * the application's global composer (the one `useI18n()` returns), and each
 * call reads its active locale, so a text written in a `computed` follows a
 * language switch. `t` is that composer's own, for a key with no `$` prefix
 * (a plural count included).
 */
export const getAppTranslation = () => {
  const { t } = getPluginI18n().i18n;
  return { ...translationOf(t), t };
};

/** What {@link getAppTranslation} returns. */
export type AppTranslation = ReturnType<typeof getAppTranslation>;
