import {
  formatDuration,
  readableNumberFormat,
} from "#dms-core/app/utils/formatter";
import { defineAsyncComponent, h } from "vue";
import type {
  DataType,
  DataTypeFormatter,
} from "#dms-core/app/composables/data-types/useDataType";
import { isObject } from "#dms-core/app/utils/type-check";
import { readRelationLabel } from "./relationBadges";
import { DEFAULT_RELATION_VALUE_KEY } from "./relationValue";
import MonoCell from "../../components/table/MonoCell.vue";
import { getAppComposedText } from "../../../../../dms-core/app/composables/translation/useComposedText";
import {
  readRowField,
  readRowTone,
  readSubline,
  rowToneTextClass,
  toneClass,
  type Row,
} from "./cellHelpers";
import { getAppTranslation } from "../../../../../dms-core/app/composables/translation/useTranslation";
import { publicComponent } from "../../registry/publicComponent";

const Sparkline = defineAsyncComponent(() =>
  Promise.resolve(publicComponent("DmsSparklineChart")),
);

const CELL_TEXT_CLASS = "text-xs";
const FIGURE_CLASS = "font-label text-xs tabular-nums";
const EMPTY = "—";

interface SelectItemOption {
  value: unknown;
  label?: string;
  icon?: string;
  textColor?: string;
  iconColor?: string;
}

interface StatusPillOptions {
  tones?: Record<string, string>;
  /** Row field holding the pill's tone, read before `tones`. */
  toneField?: string;
  subField?: string;
  /** Tone of the line under the pill when the row gives none. */
  subTone?: string;
  liveValues?: string[];
  /** The column's own type options: a select's items name the pill. */
  typeOptions?: { items?: SelectItemOption[] };
}

function statusPillTone(
  opts: StatusPillOptions,
  key: string,
  row: Row,
  item?: SelectItemOption,
) {
  return (
    readRowTone(row, opts.toneField) ??
    (opts.tones && Object.hasOwn(opts.tones, key)
      ? opts.tones[key]
      : undefined) ??
    item?.textColor ??
    item?.iconColor ??
    "neutral"
  );
}

/**
 * `status_pill`: a tinted pill led by a dot, in the tone the row gives
 * (`toneField`), the value maps to or its select item carries, with an optional line under it (a
 * failure's cause, a composed "retry Oct 10") in the row's tone, else
 * `subTone`, else the pill's.
 */
function renderStatusPill(
  value: Parameters<DataTypeFormatter>[0],
  options: Parameters<DataTypeFormatter>[2],
  row: Row,
) {
  const { processI18n } = getAppTranslation();
  const { processText } = getAppComposedText();
  const opts: StatusPillOptions = options ?? {};
  const key = String(value);
  const item = opts.typeOptions?.items?.find(
    (candidate) => String(candidate.value) === key,
  );
  const tone = statusPillTone(opts, key, row, item);
  const pill = h(publicComponent("DmsStatusPill"), {
    tone,
    label: processI18n(item?.label ?? key),
    icon: item?.icon,
    dot: opts.liveValues?.includes(key) ? "live" : "static",
  });
  const sub = readSubline(readRowField(row, opts.subField), {
    processText,
    isStringTranslated: true,
  });
  if (!sub) return pill;
  return h("span", { class: "flex min-w-0 flex-col items-start gap-0.5" }, [
    pill,
    h(
      "span",
      {
        class: [
          "max-w-full truncate text-xs",
          toneClass(sub.tone ?? opts.subTone ?? tone, "muted"),
        ],
        title: sub.text,
      },
      sub.text,
    ),
  ]);
}

interface ProgressOptions {
  doneField: string;
  totalField: string;
  errorField?: string;
}

const PERCENT = 100;

const numberOf = (value: Parameters<DataTypeFormatter>[0]): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

/** The shares of the bar the done and the failed items fill, in percent. */
export function progressShares(done: number, failed: number, total: number) {
  if (total <= 0) return { done: 0, failed: 0 };
  const clamp = (share: number) => Math.min(Math.max(share, 0), PERCENT);
  const failedShare = clamp((failed / total) * PERCENT);
  return {
    done: clamp((done / total) * PERCENT - failedShare),
    failed: failedShare,
  };
}

/**
 * `progress`: a bar filled with the items done, the failed ones in red at its
 * end, and "done / total"; green once every item is done.
 */
function renderProgress(options: Parameters<DataTypeFormatter>[2], row: Row) {
  const opts: Partial<ProgressOptions> = options ?? {};
  const done = numberOf(readRowField(row, opts.doneField));
  const total = numberOf(readRowField(row, opts.totalField));
  const failed = numberOf(readRowField(row, opts.errorField));
  const shares = progressShares(done, failed, total);
  const isComplete = total > 0 && done >= total && failed === 0;
  return h("span", { class: "flex w-full min-w-0 items-center gap-3" }, [
    h(
      "span",
      {
        class:
          "flex h-1.5 min-w-12 flex-1 overflow-hidden rounded-pill bg-elevated",
        role: "progressbar",
        "aria-valuemin": 0,
        "aria-valuemax": total,
        "aria-valuenow": done,
      },
      [
        h("span", {
          class: isComplete ? "bg-success" : "bg-(--dms-accent-fill)",
          style: { width: `${shares.done}%` },
        }),
        h("span", { class: "bg-error", style: { width: `${shares.failed}%` } }),
      ],
    ),
    h(
      "span",
      { class: [FIGURE_CLASS, "shrink-0 text-toned"] },
      `${done} / ${total}`,
    ),
  ]);
}

interface SparklineOptions {
  field: string;
  tone?: string;
}

/** `sparkline`: a small line chart of a list of numbers. */
function renderSparkline(options: Parameters<DataTypeFormatter>[2], row: Row) {
  const opts: Partial<SparklineOptions> = options ?? {};
  const series = readRowField(row, opts.field);
  const values = Array.isArray(series)
    ? series.map(Number).filter(Number.isFinite)
    : [];
  if (values.length < 2) return h("span", { class: "text-dimmed" }, EMPTY);
  return h("span", { class: "block h-6 w-24" }, [
    h(Sparkline, {
      values,
      accent: opts.tone ?? "primary",
      area: "none",
      showDot: false,
    }),
  ]);
}

const MS_PER_SECOND = 1000;
const DURATION_UNIT_MS: Record<NonNullable<DurationOptions["unit"]>, number> = {
  ms: 1,
  s: MS_PER_SECOND,
};

const withSymbol = (
  locale: string,
  value: number,
  symbol: string,
  maximumFractionDigits = 0,
): string =>
  `${readableNumberFormat(locale, { maximumFractionDigits }).format(value)} ${symbol}`;

/** A duration always in milliseconds, its digits grouped: "2,149 ms". */
export function formatMilliseconds(ms: number, locale: string): string {
  const figure = readableNumberFormat(locale, {
    maximumFractionDigits: 0,
  }).format(ms);
  return `${figure} ms`;
}

const BYTE_SYMBOLS: readonly [string, ...string[]] = [
  "B",
  "kB",
  "MB",
  "GB",
  "TB",
];
const BYTE_STEP = 1000;

const byteFractionDigits = (unitIndex: number): number =>
  unitIndex === 0 ? 0 : 1;

/** A size in bytes in its most readable unit: "12 kB", "1.4 MB". */
export function formatBytes(bytes: number, locale: string): string {
  let size = bytes;
  let unitIndex = 0;
  const shownSize = () =>
    Math.abs(Number(size.toFixed(byteFractionDigits(unitIndex))));
  while (shownSize() >= BYTE_STEP && unitIndex < BYTE_SYMBOLS.length - 1) {
    size /= BYTE_STEP;
    unitIndex += 1;
  }
  return withSymbol(
    locale,
    size,
    BYTE_SYMBOLS[unitIndex] ?? BYTE_SYMBOLS[0],
    byteFractionDigits(unitIndex),
  );
}

const FIGURE_TONE_CLASS = "text-toned";

const figure = (text: string, toneClass = FIGURE_TONE_CLASS) =>
  h("span", { class: [FIGURE_CLASS, "block text-right", toneClass] }, text);

interface DurationOptions {
  unit?: string;
  /** `readable` (the default) or `ms`. */
  format?: string;
  /** Row field holding the figure's tone. */
  toneField?: string;
}

type DurationWriter = (ms: number, locale: string) => string;

const DURATION_FORMATS: Record<
  NonNullable<DurationOptions["format"]>,
  DurationWriter
> = {
  readable: (ms, locale) =>
    formatDuration(ms, locale, { precision: "rounded" }),
  ms: formatMilliseconds,
};

/**
 * `duration`: the figure in its most readable unit, or in milliseconds
 * (`format: "ms"`), in the tone the row gives (`toneField`).
 */
function renderDuration(
  value: Parameters<DataTypeFormatter>[0],
  locale: string,
  options: Parameters<DataTypeFormatter>[2],
  row: Row,
) {
  const opts: DurationOptions = options ?? {};
  const ms = numberOf(value) * (DURATION_UNIT_MS[opts.unit ?? "ms"] ?? 1);
  const format =
    DURATION_FORMATS[opts.format ?? "readable"] ?? DURATION_FORMATS.readable;
  return figure(
    format(ms, locale),
    rowToneTextClass(row, opts.toneField, FIGURE_TONE_CLASS),
  );
}

/**
 * Cell data types a column picks through its `display` option to draw a
 * metric: a status, a progress, a series, a duration, a size, an id.
 */
interface MonoOptions {
  copy?: boolean;
  /** The column's own type options: a relation's key mapping names its label. */
  typeOptions?: {
    keyMapping?: { label?: string; value?: string };
  };
}

const MONO_RELATION_LABEL_KEY = "name";

/** The text a mono cell shows: a related row reads as its label, not as an object. */
function monoText(
  value: Parameters<DataTypeFormatter>[0],
  opts: MonoOptions,
): string {
  if (Array.isArray(value)) {
    const items: unknown[] = value;
    return items.map((item) => monoText(item, opts)).join(", ");
  }
  if (!isObject(value) || value === null) return String(value);
  const mapping = opts.typeOptions?.keyMapping;
  return readRelationLabel(
    value,
    mapping?.label || MONO_RELATION_LABEL_KEY,
    mapping?.value || DEFAULT_RELATION_VALUE_KEY,
  );
}

export const registerMetricCellTypes = (
  registerDataType: (dataType: DataType) => void,
) => {
  registerDataType({
    id: "status_pill",
    formatter: {
      default: (value, _locale, options, row) =>
        renderStatusPill(value, options, row),
    },
  });
  registerDataType({
    id: "progress",
    formatter: {
      default: (_value, _locale, options, row) => renderProgress(options, row),
      empty: (_value, _locale, options, row) => renderProgress(options, row),
    },
  });
  registerDataType({
    id: "sparkline",
    formatter: {
      default: (_value, _locale, options, row) => renderSparkline(options, row),
      empty: (_value, _locale, options, row) => renderSparkline(options, row),
    },
  });
  registerDataType({
    id: "duration",
    formatter: {
      default: (value, locale, options, row) =>
        renderDuration(value, locale, options, row),
    },
  });
  registerDataType({
    id: "bytes",
    formatter: {
      default: (value, locale) => figure(formatBytes(numberOf(value), locale)),
    },
  });
  registerDataType({
    id: "mono",
    formatter: {
      default: (value, _locale, options) => {
        const opts: MonoOptions = options ?? {};
        return h(MonoCell, {
          value: monoText(value, opts),
          copy: !!opts.copy,
          class: CELL_TEXT_CLASS,
        });
      },
    },
  });
};
