import {
  h,
  type computed,
  type onMounted,
  type onUnmounted,
  type ref,
  type useAttrs,
} from "vue";
import { vi } from "vitest";
import type { DataType } from "../../layers/dms-core/app/composables/data-types/useDataType";
import type { DataTypeConfig } from "../../layers/dms-core/app/types/data-type";
import type { Size } from "../../layers/dms-core/app/types/size";
import type * as formatterUtils from "../../layers/dms-core/app/utils/formatter";
import type { parse } from "../../layers/dms-core/app/utils/stringTypeParser";
import { isObject } from "../../layers/dms-core/app/utils/type-check";
import type * as typeChecks from "../../layers/dms-core/app/utils/type-check";
import { registerDefaultDataTypes } from "../../layers/dms-ui/app/entries/composables/data-types/registerDefaults";
import type { engine } from "./api-data-runtime";

const NOOP_FORMATTERS = [
  "formatNumber",
  "formatPrice",
  "formatPercentage",
  "formatTimeSpan",
  "formatDate",
  "getBooleanLabel",
];

export interface DefaultDataTypeGlobals
  extends Partial<typeof formatterUtils>, Partial<typeof typeChecks> {
  Size?: typeof Size;
  parse?: typeof parse;
  computed?: typeof computed;
  ref?: typeof ref;
  onMounted?: typeof onMounted;
  onUnmounted?: typeof onUnmounted;
  useAttrs?: typeof useAttrs;
  useI18n?: () => object;
  useTranslation?: () => object;
  useDmsApp?: () => object;
  useDmsState?: typeof engine.useDmsState;
  isDmsHydrating?: typeof engine.isDmsHydrating;
  useDefinedFunctions?: () => object;
}

/**
 * Stubs the globals `registerDefaultDataTypes` and its formatters read,
 * registers every default data type, and returns them keyed by id.
 */
export function registerDefaults(
  stubs?: DefaultDataTypeGlobals,
): Map<string, DataType> {
  const dataTypes = new Map<string, DataType>();
  vi.stubGlobal("h", h);
  vi.stubGlobal("isObject", isObject);
  for (const name of NOOP_FORMATTERS) vi.stubGlobal(name, () => "");
  vi.stubGlobal("useDataTypes", () => ({
    registerDataType: (dataType: DataType) =>
      dataTypes.set(dataType.id, dataType),
    getDataType: (id: string) => dataTypes.get(id),
  }));
  for (const [name, value] of Object.entries(stubs ?? {})) {
    vi.stubGlobal(name, value);
  }
  registerDefaultDataTypes();
  return dataTypes;
}

/** Minimal `DataTypeConfig` fixture with optional input component options. */
export function dataTypeConfig(
  id: string,
  options?: DataTypeConfig["inputComponent"]["options"],
): DataTypeConfig {
  return {
    id,
    compareModes: [],
    filterComponents: {},
    inputComponent: options === undefined ? {} : { options },
  };
}
