import { type ComputedRef, computed } from "vue";
import { tv } from "tailwind-variants";
import {
  isBoolean,
  isNull,
  isNumber,
  isObject,
  isString,
  isUndefined,
} from "#dms-core/app/utils/type-check";
import {
  type ConfigRecord,
  type ConfigValue,
  type DmsAtom,
  type DmsAtomKey,
  DMS_ATOMS,
} from "./atoms";

/** A theme an atom's key can extend: what `tv()` returns. */
type AtomTheme = NonNullable<Parameters<typeof tv>[0]["extend"]>;

function isConfigValue(value: unknown): value is ConfigValue {
  if (Array.isArray(value)) return value.every(isConfigValue);
  return (
    isString(value) ||
    isNumber(value) ||
    isBoolean(value) ||
    isNull(value) ||
    isUndefined(value) ||
    isConfigRecord(value)
  );
}

function isConfigRecord(value: unknown): value is ConfigRecord {
  return (
    isObject(value) &&
    !isNull(value) &&
    !Array.isArray(value) &&
    Object.values(value).every(isConfigValue)
  );
}

const isList = (value: ConfigValue): value is readonly ConfigValue[] =>
  Array.isArray(value);

const isRecord = (value: ConfigValue): value is ConfigRecord =>
  isObject(value) && !isNull(value) && !isList(value);

function isSameValue(left: ConfigValue, right: ConfigValue): boolean {
  if (isList(left) && isList(right))
    return (
      left.length === right.length &&
      left.every((item, index) => isSameValue(item, right[index]))
    );
  if (isRecord(left) && isRecord(right)) {
    const keys = Object.keys(left);
    return (
      keys.length === Object.keys(right).length &&
      keys.every(
        (key) =>
          Object.hasOwn(right, key) && isSameValue(left[key], right[key]),
      )
    );
  }
  return Object.is(left, right);
}

/**
 * What the merged `value` holds besides the DMS's `dmsValue`. The layers
 * above the DMS win each string and put their array items first, so the
 * DMS's part is each value left equal to its own and each array item equal
 * to one of its items.
 */
function aboveDms(value: ConfigValue, dmsValue: ConfigValue): ConfigValue {
  if (dmsValue === undefined) return value;
  if (isList(value) && isList(dmsValue)) {
    const items = value.filter(
      (item) => !dmsValue.some((dmsItem) => isSameValue(item, dmsItem)),
    );
    return items.length > 0 ? items : undefined;
  }
  if (isRecord(value) && isRecord(dmsValue)) {
    const entries = Object.entries(value).flatMap(([key, entry]) => {
      const above = aboveDms(entry, dmsValue[key]);
      return above === undefined ? [] : [[key, above] as const];
    });
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }
  return isSameValue(value, dmsValue) ? undefined : value;
}

function readOverride(
  config: ReturnType<typeof useDmsAppConfig>,
  key: DmsAtomKey,
): ConfigRecord | undefined {
  const ui = config.ui;
  const value = isObject(ui) && !isNull(ui) ? ui[key] : undefined;
  if (!isConfigRecord(value)) return undefined;
  const atom: DmsAtom = DMS_ATOMS[key];
  const above = aboveDms(value, atom.nuxtUi);
  return isRecord(above) ? above : undefined;
}

const overrides = new WeakMap<
  ReturnType<typeof useDmsAppConfig>,
  Map<DmsAtomKey, ComputedRef<ConfigRecord | undefined>>
>();

/**
 * The tailwind-variants config the app's layers set under `ui[key]` to
 * restyle an atom, or none. The DMS's own config under the key, for the Nuxt
 * UI component of that name, is left out. It is read once per app config,
 * and again when a development edit changes the config.
 */
export function themeOverride(key: DmsAtomKey): ConfigRecord | undefined {
  const config = useDmsAppConfig();
  let byKey = overrides.get(config);
  if (!byKey) {
    byKey = new Map();
    overrides.set(config, byKey);
  }
  let override = byKey.get(key);
  if (!override) {
    override = computed(() => readOverride(config, key));
    byKey.set(key, override);
  }
  return override.value;
}

/**
 * The atom's `theme` with the config the app's layers set under its key on
 * top, or `theme` itself when they set none.
 */
export function atomTheme<T extends AtomTheme>(key: DmsAtomKey, theme: T) {
  const override = themeOverride(key);
  return override === undefined ? theme : tv({ extend: theme, ...override });
}
