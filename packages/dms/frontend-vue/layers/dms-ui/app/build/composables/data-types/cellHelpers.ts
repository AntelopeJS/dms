import { get } from "@nuxt/ui/runtime/utils/index.js";
import type { DataTypeFormatter } from "#dms-core/app/composables/data-types/useDataType";
import {
  isBoolean,
  isNumber,
  isObject,
  isString,
} from "#dms-core/app/utils/type-check";
import { isVNode, type VNodeChild } from "vue";
import type { BlockText } from "../../../../../dms-core/app/types/composed-text";
import {
  type ComposableText,
  isComposedText,
} from "../../../../../dms-core/app/utils/composedText";
import type { Tone } from "#dms-core/app/types/tone";
import { DMS_TONE_TEXT, isDmsTone } from "../../utils/tone";

export type Row = Parameters<DataTypeFormatter>[3];

/** What an empty grid cell reads, unless its column names a `fallback`. */
export const DEFAULT_FALLBACK = "-";
/** What an empty value reads where a record is read (the detail surface). */
export const DETAIL_FALLBACK = "—";

/** What Vue draws for `value` as a child: text for anything but a node, a list or an atom. */
export function childOf(value: Parameters<DataTypeFormatter>[0]): VNodeChild {
  if (Array.isArray(value)) return value.map(childOf);
  if (
    value === null ||
    value === undefined ||
    isString(value) ||
    isNumber(value) ||
    isBoolean(value) ||
    isVNode(value)
  ) {
    return value;
  }
  return String(value);
}

const NODE_MARK = "__v_isVNode";

function holdsNodeMark(value: NonNullable<Row>): boolean {
  const seen = new Set<object>();
  const pending: object[] = [value];
  for (let level = pending.pop(); level; level = pending.pop()) {
    if (Object.hasOwn(level, NODE_MARK)) return true;
    if (seen.has(level)) continue;
    seen.add(level);
    for (const child of Object.values(level))
      if (isObject(child) && child !== null) pending.push(child);
  }
  return false;
}

/**
 * `value`, which a record holds, as data to draw. A value that would pass for
 * a node of Vue, or holds one, is drawn as `[object Object]`: Vue draws an
 * object marked as a node as the element it names, wherever it comes from.
 */
export function recordValue(
  value: Parameters<DataTypeFormatter>[0],
): Parameters<DataTypeFormatter>[0] {
  return isObject(value) && value !== null && holdsNodeMark(value)
    ? Object.prototype.toString.call(value)
    : value;
}

export const readRowField = (
  row: Row,
  field: string | undefined,
): NonNullable<Row>[string] => (field && row ? get(row, field) : undefined);

/**
 * The `Tone` a row field holds (`toneField` of a display), or nothing when the
 * field is unset or holds no known tone.
 */
export const readRowTone = (
  row: Row,
  field: string | undefined,
): Tone | undefined => {
  const tone = readRowField(row, field);
  return isString(tone) && isDmsTone(tone) ? tone : undefined;
};

/** The text colour of the row's tone, else `fallback` (the display's own). */
export const rowToneTextClass = (
  row: Row,
  field: string | undefined,
  fallback: string,
): string => {
  const tone = readRowTone(row, field);
  return tone ? DMS_TONE_TEXT[tone] : fallback;
};

export const stringOf = (
  value: Parameters<DataTypeFormatter>[0],
): string | undefined =>
  value === null || value === undefined || value === ""
    ? undefined
    : String(value);

/** Truthy the way a status reads it: a non-empty list, a set flag. */
export const isSet = (value: Parameters<DataTypeFormatter>[0]): boolean => {
  if (Array.isArray(value)) return value.length > 0;
  if (isString(value)) return value !== "" && value !== "false";
  return Boolean(value);
};

/**
 * The time zone to read a date in: UTC when its type's `options` say it is a
 * day with no time (`dayOnly`), the reader's own when it is unset.
 */
export const dayTimeZone = (
  options: Parameters<DataTypeFormatter>[2],
): { timeZone?: string } =>
  isObject(options) && options !== null && options.dayOnly === true
    ? { timeZone: "UTC" }
    : {};

const CELL_TONES: Record<
  NonNullable<Parameters<typeof toneClass>[0]>,
  string
> = {
  default: "text-toned",
  toned: "text-toned",
  highlighted: "text-highlighted",
  muted: "text-muted",
  dimmed: "text-dimmed",
  success: "text-success",
  warning: "text-warning",
  error: "text-error",
  info: "text-info",
  primary: "text-primary",
};
export const toneClass = (
  tone: string | undefined,
  fallback = "default",
): string =>
  CELL_TONES[tone ?? fallback] ?? CELL_TONES[fallback] ?? CELL_TONES.default;

/**
 * A cell's secondary line with its tone, as a row field holds it. Mirror of
 * `CellSubline` from `@antelopejs/interface-dms/base/table-view`.
 */
export interface CellSubline {
  text: BlockText;
  tone?: string;
}

/** A secondary line written in the reader's language, ready to draw. */
export interface ResolvedSubline {
  text: string;
  /** The row's own tone, when it gives one. */
  tone?: string;
}

/** How a display reads the row field of its secondary line. */
export interface SublineReading {
  processText: (text: ComposableText) => string;
  /**
   * Whether a bare string is a block text (`$`-prefixed for an i18n key)
   * rather than data drawn as written (an address under a name).
   */
  isStringTranslated: boolean;
}

const isCellSubline = (
  value: Parameters<DataTypeFormatter>[0],
): value is CellSubline =>
  isObject(value) &&
  value !== null &&
  "text" in value &&
  !isComposedText(value);

const toSubline = (text: string, tone?: string): ResolvedSubline | undefined =>
  text ? { text, tone } : undefined;

/**
 * The secondary line a row field holds — a string, a composed text, or a text
 * and its tone — or nothing for an empty field.
 */
export function readSubline(
  value: Parameters<DataTypeFormatter>[0],
  { processText, isStringTranslated }: SublineReading,
): ResolvedSubline | undefined {
  if (isCellSubline(value)) {
    return toSubline(processText(value.text), value.tone);
  }
  if (isComposedText(value)) return toSubline(processText(value));
  const plain = stringOf(value);
  if (!plain) return undefined;
  return toSubline(isStringTranslated ? processText(plain) : plain);
}
