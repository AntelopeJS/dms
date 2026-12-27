<script setup lang="ts">
import { computed } from "vue";
import {
  resolveBlockState,
  useBlockStateAttributes,
} from "../../build/composables/blocks/blockDataState";
import DmsStatCell from "../../build/components/stat/StatCell.vue";
import { DMS_TONE_CARD, DMS_TONE_TEXT } from "../../build/utils/tone";
import type { Tone } from "#dms-core/app/types/tone";

import { useDefaultCurrency } from "#dms-core/app/composables/useDefaultCurrency";
import { currencyCodeOf, type MoneyUnit } from "#dms-core/app/utils/money";
import { useChartFetch } from "../../composables/chart/useChartFetch";
import { readFetchNotFound } from "../../build/utils/fetchNotFound";
import DmsBlockInlineStatus from "../../build/components/blocks/BlockInlineStatus.vue";
import {
  ABSENT_VALUE_PARTS,
  formatValue,
  formatValueParts,
} from "../../composables/chart/formatValue";
import { resolveSparklineAccent } from "../../composables/chart/resolveSparklineAccent";
import { usePeriodComparisonDisplay } from "../../build/composables/period/periodComparison";
import type {
  KpiCardResponse,
  ValueFormat,
  ValuePrecision,
} from "../../composables/chart/types";
import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";

interface Props extends DefaultComponentProps {
  title: string;
  /**
   * "stat" = the compact stat card (a StatGroup `cards` cell): icon well,
   * label + value, delta.
   */
  variant?: "default" | "stat";
  description?: string;
  icon?: string;
  /** Tints the whole card; absent, the card is plain. */
  tone?: Tone;
  fetchUrl?: string;
  fetchUrlMethod?: string;
  periodScope?: string;
  /** Topics whose events make the card read `fetchUrl` again. */
  realtimeTopic?: string | string[];
  valueFormat?: ValueFormat;
  /** ISO 4217 code of an amount; defaults to the project's currency. */
  currencyCode?: string;
  /** How an amount is stored with `valueFormat: "currency"`: minor units unless `"major"`. */
  unit?: MoneyUnit;
  valuePrecision?: ValuePrecision;
  showDelta?: boolean;
  /** "vs 1 234" next to the change, when the data carries `previousValue`. */
  showPreviousValue?: boolean;
  showSparkline?: boolean;
  sparklineAccent?: string;
  invert?: boolean;
  compareLabel?: string;
  staticValue?: number;
  staticDelta?: number;
  staticPreviousValue?: number;
  staticSparkline?: number[];
}

const DEFAULT_FALLBACK_ICON = "i-ph-chart-bar";

const POSITIVE_SPARKLINE_ACCENT = "primary";

const props = withDefaults(defineProps<Props>(), {
  variant: "default",
  showDelta: true,
  showPreviousValue: true,
  showSparkline: false,
  valueFormat: "compact",
  sparklineAccent: "auto",
});

const currency = computed(() =>
  currencyCodeOf(props.currencyCode, useDefaultCurrency()),
);
const writing = computed(() => ({
  precision: props.valuePrecision,
  unit: props.unit,
}));

const { locale, t } = useI18n();
const { processI18n } = useTranslation();
useComponentEvent(props.componentId);
const { state: watchState } = useWatch(
  props.watchActions || [],
  props.componentId,
);
const watchKey = computed(() => JSON.stringify(watchState.value));

const staticData = computed<KpiCardResponse | null>(() => {
  if (props.staticValue === undefined) return null;
  return {
    value: props.staticValue,
    delta: props.staticDelta,
    previousValue: props.staticPreviousValue,
    sparkline: props.staticSparkline,
  };
});

const { data, isLoading, error, refresh } = useChartFetch<KpiCardResponse>({
  fetchUrl: props.fetchUrl,
  fetchUrlMethod: props.fetchUrlMethod,
  routeParams: () => props.routeParams,
  periodScope: props.periodScope,
  realtimeTopic: props.realtimeTopic,
  staticData: () => staticData.value,
  watchSource: () => watchKey.value,
});

const comparison = usePeriodComparisonDisplay(props.periodScope);
const value = computed(() => data.value?.value);
const delta = computed(() =>
  comparison.isOff.value ? null : (data.value?.delta ?? null),
);
const previousValue = computed(() =>
  comparison.isOff.value ? undefined : data.value?.previousValue,
);
const sparkline = computed(() => data.value?.sparkline ?? []);

const formattedParts = computed(() =>
  value.value === undefined
    ? ABSENT_VALUE_PARTS
    : formatValueParts(
        value.value,
        props.valueFormat,
        locale.value,
        currency.value,
        writing.value,
      ),
);

const previousText = computed(() => {
  if (!props.showPreviousValue || previousValue.value === undefined) return "";
  const formatted = formatValue(
    previousValue.value,
    props.valueFormat,
    locale.value,
    currency.value,
    writing.value,
  );
  return t("dms.chart.versus_value", { value: formatted });
});

const blockAttributes = useBlockStateAttributes("KpiCard", () =>
  resolveBlockState({
    loading: isLoading.value,
    failed: Boolean(error.value),
    hasContent: value.value !== undefined,
  }),
);

const isFirstLoad = computed(() => isLoading.value && data.value === null);

const hasError = computed(
  () => !isLoading.value && data.value === null && Boolean(error.value),
);

const notFound = computed(() =>
  hasError.value ? readFetchNotFound(error.value) : null,
);

const isRefreshing = computed(() => isLoading.value && data.value !== null);
const showTrend = computed(() => props.showDelta && delta.value !== null);

const showTrendLine = computed(
  () => props.showDelta && !comparison.isOff.value,
);
const hasSparkline = computed(
  () => props.showSparkline && sparkline.value.length > 0,
);

const caption = computed(() => data.value?.caption);

const footnote = computed(() => {
  if (caption.value) return caption.value;
  const isComparing = delta.value !== null;
  const text = (isComparing && props.compareLabel) || props.description;
  if (text) return processI18n(text);
  return isComparing ? (comparison.label.value ?? "") : "";
});

const hasFootnoteLine = computed(
  () =>
    !!props.description ||
    (!comparison.isOff.value &&
      !!(props.compareLabel || comparison.label.value)),
);
const holdsFootnoteLine = computed(
  () => !footnote.value && hasFootnoteLine.value,
);

const resolvedSparklineAccent = computed(() =>
  resolveSparklineAccent(
    props.sparklineAccent,
    { delta: delta.value, sparkline: sparkline.value, invert: props.invert },
    POSITIVE_SPARKLINE_ACCENT,
  ),
);

const resolvedIcon = computed(() => props.icon || DEFAULT_FALLBACK_ICON);
const isStat = computed(() => props.variant === "stat");
const toneCardClass = computed(() =>
  props.tone ? DMS_TONE_CARD[props.tone] : undefined,
);
const toneIconClass = computed(() =>
  props.tone ? DMS_TONE_TEXT[props.tone] : "text-dimmed",
);
</script>

<template>
  <DmsStatCell
    v-if="isStat"
    v-bind="blockAttributes"
    :eyebrow="processI18n(title)"
    :icon="resolvedIcon"
    :tone="tone ?? 'primary'"
    :class="toneCardClass"
    :loading="isFirstLoad"
    :refreshing="isRefreshing"
    :aria-busy="isFirstLoad"
  >
    <template v-if="hasError" #status>
      <DmsBlockInlineStatus
        class="min-w-0 flex-wrap"
        :state="notFound ? 'not-found' : 'error'"
        :not-found="notFound"
        @retry="refresh()"
      />
    </template>
    <template #value>
      <span
        v-if="formattedParts.unit && formattedParts.unitIsPrefix"
        class="text-muted mr-0.5 text-[0.6em] font-medium"
      >
        {{ formattedParts.unit }}
      </span>
      <span>{{ formattedParts.value }}</span>
      <span
        v-if="formattedParts.unit && !formattedParts.unitIsPrefix"
        class="text-muted ml-0.5 text-[0.6em] font-medium"
      >
        {{ formattedParts.unit }}
      </span>
    </template>
    <!-- While the change is still to come, the trend's line keeps its
         place: toggling a comparison never resizes the card. With no
         comparison selected it goes. So does the sparkline's box keep its
         place, from the first load on: the aside is taller than the value
         column with it, and the card would grow. -->
    <template
      v-if="!hasError && (showTrendLine || previousText || showSparkline)"
      #aside
    >
      <div class="ml-auto grid shrink-0 justify-items-end gap-1">
        <div
          v-if="showTrendLine || previousText"
          class="flex h-4 items-center gap-1.5"
        >
          <DmsTrendBadge
            v-if="showTrend"
            :delta="delta"
            :invert="invert"
            variant="text"
          />
          <span
            v-if="previousText"
            class="text-dimmed text-xs whitespace-nowrap tabular-nums"
          >
            {{ previousText }}
          </span>
        </div>
        <div v-if="showSparkline" class="h-6 w-16">
          <DmsSparklineChart
            v-if="hasSparkline"
            :values="sparkline"
            :accent="resolvedSparklineAccent"
            :aria-label="processI18n(title)"
          />
          <USkeleton
            v-else-if="isFirstLoad"
            :aria-label="t('dms.a11y.loading')"
            class="size-full"
          />
        </div>
      </div>
    </template>
  </DmsStatCell>

  <DmsCardPanel
    v-else
    v-bind="blockAttributes"
    :padded="false"
    class="flex min-h-33 flex-col gap-1.5 px-4 py-4 sm:px-4.5"
    :class="toneCardClass"
    :aria-busy="isFirstLoad"
  >
    <div class="flex min-w-0 items-center gap-2">
      <UIcon
        :name="resolvedIcon"
        class="size-3.75 shrink-0"
        :class="toneIconClass"
        :aria-hidden="true"
      />
      <DmsEyebrowLabel tone="muted" :label="processI18n(title)" />
    </div>
    <!-- The value's placeholder takes its 33px line. -->
    <USkeleton
      v-if="isFirstLoad"
      :aria-label="t('dms.a11y.loading')"
      class="mt-1 h-8.25 w-32"
    />
    <DmsBlockInlineStatus
      v-else-if="hasError"
      class="mt-auto"
      :state="notFound ? 'not-found' : 'error'"
      :not-found="notFound"
      @retry="refresh()"
    />
    <p
      v-else
      class="text-highlighted font-data mt-1 text-3xl leading-none font-semibold tracking-tight tabular-nums transition-opacity"
      :class="isRefreshing && 'opacity-55'"
    >
      <span
        v-if="formattedParts.unit && formattedParts.unitIsPrefix"
        class="text-muted mr-0.5 text-[0.6em] font-medium tracking-normal"
      >
        {{ formattedParts.unit }}
      </span>
      <span>{{ formattedParts.value }}</span>
      <span
        v-if="formattedParts.unit && !formattedParts.unitIsPrefix"
        class="text-muted ml-0.5 text-[0.6em] font-medium tracking-normal"
      >
        {{ formattedParts.unit }}
      </span>
    </p>
    <!-- The trend (a 24px line) and the footnote (16px) as the loaded card
         lays them out; the footnote is a prop, so it is known up front. -->
    <div
      v-if="isFirstLoad && (showTrendLine || hasFootnoteLine || showSparkline)"
      class="mt-auto flex items-end gap-2"
    >
      <div class="grid">
        <div v-if="showTrendLine" class="flex h-6 items-center">
          <USkeleton :aria-label="t('dms.a11y.loading')" class="h-3 w-14.5" />
        </div>
        <div v-if="hasFootnoteLine" class="flex h-4 items-center">
          <USkeleton :aria-label="t('dms.a11y.loading')" class="h-2.5 w-28" />
        </div>
      </div>
      <USkeleton
        v-if="showSparkline"
        :aria-label="t('dms.a11y.loading')"
        class="ml-auto h-8.5 w-24"
      />
    </div>
    <!-- The trend's line holds its place, as in the skeleton, while there is
         no change to show yet: no "0%" stand-in, and toggling a comparison
         never moves the footnote. With no comparison selected on the scope,
         the line goes, and the comparison label with it. -->
    <div
      v-else-if="
        !hasError &&
        (showTrendLine ||
          previousText ||
          footnote ||
          holdsFootnoteLine ||
          hasSparkline)
      "
      class="mt-auto flex items-end gap-2"
    >
      <div class="min-w-0">
        <div
          v-if="showTrendLine || previousText"
          class="flex h-6 min-w-0 items-center gap-2"
        >
          <DmsTrendBadge
            v-if="showTrend"
            :delta="delta"
            :invert="invert"
            variant="text"
          />
          <span
            v-if="previousText"
            class="text-dimmed truncate text-xs tabular-nums"
          >
            {{ previousText }}
          </span>
        </div>
        <p
          v-if="footnote"
          class="text-dimmed truncate text-xs max-sm:whitespace-normal"
        >
          {{ footnote }}
        </p>
        <span
          v-else-if="holdsFootnoteLine"
          class="block h-4"
          aria-hidden="true"
        />
      </div>
      <div
        v-if="hasSparkline"
        class="ml-auto h-8.5 w-24 shrink-0 transition-opacity"
        :class="isRefreshing && 'opacity-55'"
      >
        <DmsSparklineChart
          :values="sparkline"
          :accent="resolvedSparklineAccent"
          :aria-label="processI18n(title)"
        />
      </div>
    </div>
  </DmsCardPanel>
</template>
