import {
  type AppContext,
  computed,
  getCurrentInstance,
  type Ref,
  shallowRef,
} from "vue";
import { tv } from "../utils/tv";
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

function withoutDmsConfig(
  value: ConfigValue,
  dmsValue: ConfigValue,
): ConfigValue {
  if (dmsValue === undefined) return value;
  if (isList(value) && isList(dmsValue)) {
    const items = value.filter(
      (item) => !dmsValue.some((dmsItem) => isSameValue(item, dmsItem)),
    );
    return items.length > 0 ? items : undefined;
  }
  if (isRecord(value) && isRecord(dmsValue)) {
    const entries = Object.entries(value).flatMap(([key, entry]) => {
      const above = withoutDmsConfig(entry, dmsValue[key]);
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
  const above = withoutDmsConfig(value, atom.nuxtUi);
  return isRecord(above) ? above : undefined;
}

const overrides = new WeakMap<
  AppContext | ReturnType<typeof useDmsAppConfig>,
  Map<DmsAtomKey, Readonly<Ref<ConfigRecord | undefined>>>
>();

/**
 * The tailwind-variants config the app's layers set under `ui[key]` to
 * restyle an atom, or none. The DMS's own config under the key, for the Nuxt
 * UI component of that name, is left out. It follows an edit of the config in
 * the browser. A server reads each key once per page it renders, since a
 * render there evaluates a computed again on every read.
 */
export function themeOverride(key: DmsAtomKey): ConfigRecord | undefined {
  const config = useDmsAppConfig();
  const owner = import.meta.env.SSR ? getCurrentInstance()?.appContext : config;
  if (!owner) return readOverride(config, key);
  let byKey = overrides.get(owner);
  if (!byKey) {
    byKey = new Map();
    overrides.set(owner, byKey);
  }
  let override = byKey.get(key);
  if (!override) {
    override = import.meta.env.SSR
      ? shallowRef(readOverride(config, key))
      : computed(() => readOverride(config, key));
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
