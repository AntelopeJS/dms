<script setup lang="ts">
import { computed, provide, reactive } from "vue";
import {
  hasDrawablePoints,
  resolveBlockState,
  useBlockStateAttributes,
} from "../../build/composables/blocks/blockDataState";
import { useFetchStatus } from "../../build/composables/blocks/useFetchStatus";
import { useWatchSource } from "../../build/composables/blocks/useWatchSource";
import DmsBlockStatus from "../../build/components/blocks/BlockStatus.vue";

import { useDefaultCurrency } from "#dms-core/app/composables/useDefaultCurrency";
import { currencyCodeOf, type MoneyUnit } from "#dms-core/app/utils/money";
import { useChartFetch } from "../../composables/chart/useChartFetch";
import {
  ABSENT_VALUE_TEXT,
  formatValue,
} from "../../composables/chart/formatValue";
import { resolveChartColor } from "../../composables/chart/useChartTheme";
import { useThemeRevision } from "../../composables/chart/useThemeRevision";
import { usePeriodComparisonDisplay } from "../../build/composables/period/periodComparison";
import { localizeSeries } from "../../composables/chart/localizeSeries";
import {
  NESTED_CHART_INJECT_KEY,
  type ChartCardResponse,
  type ChartSeries,
  type NestedChartContext,
  type ValueFormat,
  type ValuePrecision,
} from "../../composables/chart/types";
import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";
import {
  drawableSeries,
  responseSeries,
} from "../../build/composables/chart/groupPoints";

interface Props extends DefaultComponentProps {
  title: string;
  description?: string;
  icon?: string;
  fetchUrl?: string;
  fetchUrlMethod?: string;
  periodScope?: string;
  realtimeTopic?: string | string[];
  valueFormat?: ValueFormat;
  /** ISO 4217 code of an amount; defaults to the project's currency. */
  currencyCode?: string;
  /** How an amount is stored with `valueFormat: "currency"`: minor units unless `"major"`. */
  unit?: MoneyUnit;
  valuePrecision?: ValuePrecision;
  showDelta?: boolean;
  /** A rising value is the bad outcome: the delta's colours swap. */
  invert?: boolean;
  showLegend?: boolean;
  /** The wrapped chart draws its own legend, naming each series. */
  showSeriesLegend?: boolean;
  primaryLabel?: string;
  comparisonLabel?: string;
}

const COMPARISON_COLOR_TOKEN = "--dms-chart-2";
useThemeRevision();
const comparisonColor = computed(() =>
  resolveChartColor(COMPARISON_COLOR_TOKEN),
);
const LEGEND_KEY_CLASS = "size-2 shrink-0 rounded-xs";

const props = withDefaults(defineProps<Props>(), {
  showDelta: true,
  showLegend: true,
  valueFormat: "compact",
});

const currency = computed(() =>
  currencyCodeOf(props.currencyCode, useDefaultCurrency()),
);

const { t, locale } = useI18n();
const { processI18n } = useTranslation();
useComponentEvent(props.componentId);

const fetched = useChartFetch<ChartCardResponse>({
  fetchUrl: props.fetchUrl,
  fetchUrlMethod: props.fetchUrlMethod,
  routeParams: () => props.routeParams,
  periodScope: props.periodScope,
  realtimeTopic: props.realtimeTopic,
  watchSource: useWatchSource(props),
});
const { data, isLoading, error, refresh } = fetched;

const comparison = usePeriodComparisonDisplay(props.periodScope);
const value = computed(() => data.value?.value);
const previousValue = computed(() =>
  comparison.isOff.value ? undefined : data.value?.previousValue,
);
const delta = computed(() =>
  comparison.isOff.value ? null : (data.value?.delta ?? null),
);

function localized(entry: ChartSeries): ChartSeries {
  return localizeSeries(entry, processI18n);
}

const cardSeriesOn: NonNullable<NestedChartContext["cardSeriesOn"]> = (
  xaxisType,
) =>
  responseSeries(
    data.value?.series ?? [],
    processI18n(props.title),
    xaxisType,
  ).map(localized);

const cardSeries = computed<ChartSeries[]>(() => cardSeriesOn("category"));

const cardComparisonSeries = computed<ChartSeries[]>(() =>
  comparison.isOff.value
    ? []
    : drawableSeries(data.value?.comparisonSeries ?? []).map((entry) => ({
        ...localized(entry),
        color: entry.color ?? comparisonColor.value,
      })),
);

function format(figure: number): string {
  return formatValue(figure, props.valueFormat, locale.value, currency.value, {
    precision: props.valuePrecision,
    unit: props.unit,
  });
}

const formatted = computed(() =>
  value.value === undefined ? ABSENT_VALUE_TEXT : format(value.value),
);

const previousFormatted = computed(() =>
  previousValue.value !== undefined
    ? t("dms.chart.versus_value", { value: format(previousValue.value) })
    : null,
);

const hasComparison = computed(() => cardComparisonSeries.value.length > 0);

const nestedContext: NestedChartContext = reactive({
  cardSeries,
  cardSeriesOn,
  cardComparisonSeries,
  isLoading,
  hideLegend: computed(() => !props.showSeriesLegend),
  valueFormat: computed(() => props.valueFormat),
  currencyCode: currency,
  unit: computed(() => props.unit),
  valuePrecision: computed(() => props.valuePrecision),
});

provide(NESTED_CHART_INJECT_KEY, nestedContext);

const primaryLegendLabel = computed(() =>
  props.primaryLabel
    ? processI18n(props.primaryLabel)
    : t("dms.chart.legend_period"),
);

const comparisonLegendLabel = computed(() =>
  props.comparisonLabel
    ? processI18n(props.comparisonLabel)
    : (comparison.legendLabel.value ?? t("dms.chart.legend_comparison")),
);

const blockAttributes = useBlockStateAttributes("ChartCard", () =>
  resolveBlockState({
    loading: isLoading.value,
    failed: Boolean(error.value),
    hasContent:
      value.value !== undefined ||
      hasDrawablePoints(cardSeries.value) ||
      hasDrawablePoints(cardComparisonSeries.value),
  }),
);

const { isFirstLoad, isRefreshing, hasError, notFound } =
  useFetchStatus(fetched);

const showTrend = computed(() => props.showDelta && delta.value !== null);
const hasMeta = computed(
  () => showTrend.value || !!previousFormatted.value || !!props.description,
);
</script>

<template>
  <DmsCardPanel
    v-bind="blockAttributes"
    :padded="false"
    class="flex min-w-0 flex-col"
  >
    <div class="flex flex-wrap items-start gap-3 px-4 pt-4 pb-1.5 sm:px-4.5">
      <div class="grid min-w-0 justify-items-start">
        <div class="flex max-w-full min-w-0 items-center gap-2">
          <UIcon
            v-if="icon"
            :name="icon"
            class="text-dimmed size-3.75 shrink-0"
            :aria-hidden="true"
          />
          <DmsEyebrowLabel
            tone="muted"
            truncate
            class="max-w-full max-sm:whitespace-normal"
            :label="processI18n(title)"
          />
        </div>
        <div
          v-if="!hasError"
          class="text-highlighted font-data mt-2 text-3xl leading-none font-semibold tracking-tight tabular-nums"
        >
          <USkeleton
            v-if="isFirstLoad"
            :aria-label="t('dms.a11y.loading')"
            class="h-8.25 w-36"
          />
          <span
            v-else
            class="transition-opacity"
            :class="isRefreshing && 'opacity-55'"
          >
            {{ formatted }}
          </span>
        </div>
        <!-- The trend line arrives with the data: its row is held meanwhile. -->
        <div
          v-if="isFirstLoad && showDelta"
          class="mt-1.5 flex h-5 items-center gap-2"
          aria-hidden="true"
        >
          <USkeleton
            :aria-label="t('dms.a11y.loading')"
            class="rounded-pill h-4 w-14"
          />
          <USkeleton :aria-label="t('dms.a11y.loading')" class="h-3 w-20" />
        </div>
        <div
          v-else-if="hasMeta && !hasError"
          class="mt-1.5 flex flex-wrap items-center gap-2 transition-opacity"
          :class="isRefreshing && 'opacity-55'"
        >
          <DmsTrendBadge v-if="showTrend" :delta="delta" :invert="invert" />
          <span v-if="previousFormatted" class="text-dimmed text-xs">
            {{ previousFormatted }}
          </span>
          <span v-else-if="description" class="text-dimmed text-xs">
            {{ processI18n(description) }}
          </span>
        </div>
      </div>
      <div
        v-if="showLegend && hasComparison"
        class="text-muted ml-auto flex items-center gap-3.5 text-xs"
      >
        <span class="flex items-center gap-1.5">
          <span
            :class="LEGEND_KEY_CLASS"
            class="bg-(--dms-sparkline)"
            aria-hidden="true"
          />
          {{ primaryLegendLabel }}
        </span>
        <span class="flex items-center gap-1.5">
          <!-- The token itself, not its resolved value: a server render
            cannot read the theme, and must draw what the browser draws. -->
          <span
            :class="LEGEND_KEY_CLASS"
            class="bg-(--dms-chart-2)"
            aria-hidden="true"
          />
          {{ comparisonLegendLabel }}
        </span>
      </div>
    </div>
    <div class="px-3.5 pt-2.5 pb-3.5 sm:pr-4.5">
      <DmsBlockStatus
        v-if="hasError"
        :state="notFound ? 'not-found' : 'error'"
        :not-found="notFound"
        :card="false"
        @retry="refresh()"
      />
      <slot
        v-else
        :series="cardSeries"
        :comparison-series="cardComparisonSeries"
      />
    </div>
  </DmsCardPanel>
</template>
