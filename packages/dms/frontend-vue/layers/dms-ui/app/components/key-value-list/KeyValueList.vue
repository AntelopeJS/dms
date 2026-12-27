<script setup lang="ts">
import { readableNumberFormat } from "#dms-core/app/utils/formatter";
import { amountInMajorUnit, type MoneyUnit } from "#dms-core/app/utils/money";
import { isNumber, isString } from "#dms-core/app/utils/type-check";
import { useDefaultCurrency } from "#dms-core/app/composables/useDefaultCurrency";
import { pageLink } from "../../build/composables/page/pageUrlValues";
import { type Slot, computed } from "vue";
import { regionalDateTimeFormat } from "#dms-core/app/utils/regional";
import { DMS_TONE_TEXT } from "../../build/utils/tone";
import type { Tone } from "#dms-core/app/types/tone";

/**
 * How a value is drawn: `text` plain, `status` a tinted pill, `money` a
 * currency amount, `date` a localized date, `link` an accent link, `mono` an
 * identifier or a figure in the mono font.
 */
export type KeyValueType =
  "text" | "status" | "money" | "date" | "link" | "mono";

export interface KeyValueItem {
  /** Stable key; the position is used without one. */
  id?: string;
  label: string;
  /** Raw value; `null`/`undefined` renders as an em dash. */
  value?: string | number | null;
  type?: KeyValueType;
  /** Route, `#anchor` or URL the value links to (any type). */
  to?: string;
  /** Text color (text, mono, money, date) or pill tone (status). */
  tone?: Tone;
  /** Dim note after the value ("Authenticator app"). */
  detail?: string;
  /** ISO 4217 code of a `money` value; overrides the list's `currency`. */
  currency?: string;
  /** How a `money` value is stored; overrides the list's `unit`. */
  unit?: MoneyUnit;
  /** This value alone is still loading: a skeleton stands in for it. */
  loading?: boolean;
  /** Draws a button copying the value as it is shown. */
  copy?: boolean;
  /** Text the copy button copies instead of the shown value; implies `copy`. */
  copyValue?: string;
  /**
   * The row spans every column, its value under its label: a long value wraps
   * and keeps its line breaks.
   */
  fullWidth?: boolean;
}

interface KeyValueListProps {
  items?: KeyValueItem[];
  /** Tighter rows (32px instead of 38px) for side panels. */
  dense?: boolean;
  /** Columns once the list is wide enough (1–3); one when narrow. */
  columns?: number;
  /** Loading: values turn to skeletons, or `skeletonCount` rows are drawn. */
  loading?: boolean;
  skeletonCount?: number;
  /** Default ISO 4217 code of `money` values; the project's currency when unset. */
  currency?: string;
  /** How `money` values are stored: minor units (cents) unless `"major"`. */
  unit?: MoneyUnit;
  /** Attributes the row at an index carries on its root element. */
  itemAttrs?: (index: number) => Record<string, string> | undefined;
}

interface KeyValueListSlots {
  /** Replaces a value cell; receives the item and its formatted text. */
  value?: (props: {
    item: KeyValueItem;
    formatted: string;
  }) => ReturnType<Slot>;
}

const props = withDefaults(defineProps<KeyValueListProps>(), {
  items: () => [],
  dense: false,
  columns: 1,
  loading: false,
  skeletonCount: 3,
  itemAttrs: undefined,
});
const slots = defineSlots<KeyValueListSlots>();

const EMPTY_VALUE = "—";
const MAX_COLUMNS = 3;

const COLUMN_CLASSES: Record<
  NonNullable<KeyValueListProps["columns"]>,
  string
> = {
  1: "",
  2: "gap-x-8 @min-[560px]:grid-cols-2",
  3: "gap-x-8 @min-[560px]:grid-cols-2 @min-[840px]:grid-cols-3",
};

const { locale, t } = useI18n();

const columnCount = computed(() =>
  Math.min(MAX_COLUMNS, Math.max(1, Math.round(props.columns))),
);

const columnClass = computed(() => COLUMN_CLASSES[columnCount.value]);

/** Where the row at each position joins the first line, which has no rule above it, as the class that drops its rule. The first row has none to drop. */
const FIRST_LINE_CLASSES = [
  undefined,
  "@min-[560px]:border-t-0",
  "@min-[840px]:border-t-0",
];

/** The rule above a row: the first row has none, and the others carry one that {@link FIRST_LINE_CLASSES} drops. */
function ruleClass(index: number): string {
  return index === 0 ? "border-t-0" : "border-t-thin";
}

const fullWidthIndex = computed(() => {
  const index = props.items.findIndex((item) => item.fullWidth);
  return index === -1 ? props.items.length : index;
});

function firstLineClass(index: number): string | undefined {
  const isOnFirstLine =
    index === 0 || (index < columnCount.value && index < fullWidthIndex.value);
  return isOnFirstLine ? FIRST_LINE_CLASSES[index] : undefined;
}

const FULL_WIDTH_CLASS = "col-span-full flex-col items-stretch";
const INLINE_CLASS = "flex-wrap items-center gap-x-3";
const FULL_WIDTH_VALUE_CLASS = "wrap-anywhere whitespace-pre-line";
const INLINE_VALUE_CLASS =
  "ms-auto flex flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5 text-end";

function rowClass(index: number, isFullWidth = false): (string | undefined)[] {
  return [
    "border-muted flex gap-y-0.5",
    isFullWidth ? FULL_WIDTH_CLASS : INLINE_CLASS,
    props.dense ? "min-h-8 py-1" : "min-h-9.5 py-1.5",
    ruleClass(index),
    firstLineClass(index),
  ];
}
const showPlaceholders = computed(
  () => props.loading && props.items.length === 0,
);

type ValueFormatter = (item: KeyValueItem, value: string | number) => string;

function formatNumber(_item: KeyValueItem, value: string | number): string {
  if (!isNumber(value)) return value;
  return readableNumberFormat(locale.value).format(value);
}

function formatMoney(item: KeyValueItem, value: string | number): string {
  if (!isNumber(value)) return value;
  const currency = item.currency ?? props.currency ?? useDefaultCurrency();
  const amount = amountInMajorUnit(value, item.unit ?? props.unit, currency);
  try {
    return readableNumberFormat(locale.value, {
      style: "currency",
      currency,
    }).format(amount);
  } catch {
    return formatNumber(item, amount);
  }
}

const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

function formatDate(_item: KeyValueItem, value: string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const isCalendarDay = isString(value) && CALENDAR_DAY.test(value);
  return regionalDateTimeFormat(locale.value, {
    dateStyle: "medium",
    ...(isCalendarDay && { timeZone: "UTC" }),
  }).format(date);
}

const FORMATTERS: Partial<Record<KeyValueType, ValueFormatter>> = {
  money: formatMoney,
  date: formatDate,
};

const TYPE_CLASSES: Partial<Record<KeyValueType, string>> = {
  link: "text-primary font-semibold",
  mono: "font-label text-xs tabular-nums",
  money: "font-data tabular-nums",
};

function format(item: KeyValueItem): string {
  if (item.value === null || item.value === undefined || item.value === "") {
    return EMPTY_VALUE;
  }
  const formatter = FORMATTERS[item.type ?? "text"] ?? formatNumber;
  return formatter(item, item.value);
}

function valueClass(item: KeyValueItem): string[] {
  const type = item.type ?? "text";
  const color =
    type === "link"
      ? ""
      : item.tone
        ? DMS_TONE_TEXT[item.tone]
        : "text-highlighted";

  return ["wrap-anywhere", color, TYPE_CLASSES[type] ?? ""];
}

function copyTextOf(item: KeyValueItem): string | undefined {
  if (item.copyValue) return item.copyValue;
  if (!item.copy) return undefined;
  const formatted = format(item);
  return formatted === EMPTY_VALUE ? undefined : formatted;
}

function keyOf(item: KeyValueItem, index: number): string {
  return item.id ?? `${index}-${item.label}`;
}
</script>

<template>
  <!-- grid-cols-1: minmax(0, 1fr) tracks, so a long value truncates instead
       of widening the list past a narrow screen. -->
  <div class="@container">
    <dl
      class="grid grid-cols-1"
      :class="[columnClass, props.dense ? 'text-xs' : 'text-md']"
      :aria-busy="props.loading || undefined"
    >
      <template v-if="showPlaceholders">
        <div
          v-for="index in props.skeletonCount"
          :key="index"
          :class="rowClass(index - 1)"
        >
          <dt class="min-w-30 flex-none">
            <USkeleton :aria-label="t('dms.a11y.loading')" class="h-3 w-20" />
          </dt>
          <dd class="ms-auto">
            <USkeleton :aria-label="t('dms.a11y.loading')" class="h-3 w-24" />
          </dd>
        </div>
      </template>
      <template v-else>
        <div
          v-for="(item, index) in props.items"
          :key="keyOf(item, index)"
          :class="rowClass(index, item.fullWidth)"
          v-bind="props.itemAttrs?.(index)"
        >
          <dt class="text-muted min-w-30 flex-none">{{ item.label }}</dt>
          <dd
            class="min-w-0"
            :class="
              item.fullWidth ? FULL_WIDTH_VALUE_CLASS : INLINE_VALUE_CLASS
            "
          >
            <USkeleton
              v-if="props.loading || item.loading"
              :aria-label="t('dms.a11y.loading')"
              class="h-3 w-24"
            />
            <slot
              v-else-if="slots.value"
              name="value"
              :item="item"
              :formatted="format(item)"
            />
            <template v-else>
              <component
                :is="item.to ? 'DmsAutoLink' : 'span'"
                :to="pageLink(item.to)"
                class="min-w-0"
                :class="item.to && item.type !== 'status' && 'hover:underline'"
              >
                <DmsStatusPill
                  v-if="item.type === 'status'"
                  :tone="item.tone ?? 'neutral'"
                  :label="format(item)"
                />
                <span v-else class="block" :class="valueClass(item)">
                  {{ format(item) }}
                </span>
              </component>
              <span v-if="item.detail" class="text-dimmed truncate text-xs">
                {{ item.detail }}
              </span>
            </template>
            <!-- -my-1: the button is taller than a dense row's text line. -->
            <DmsCopyButton
              v-if="!props.loading && !item.loading && copyTextOf(item)"
              :value="copyTextOf(item)!"
              class="-my-1"
            />
          </dd>
        </div>
      </template>
    </dl>
  </div>
</template>
