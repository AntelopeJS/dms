<script setup lang="ts">
import { computed } from "vue";

/**
 * The charts of the dashboard in one small card, each drawing what a choice of
 * the chart atom styles: a two-series column chart (the bar radius, the grid,
 * the series fill and the font of the axes), a donut with its legend (the
 * thickness and the legend marker), a sparkline (the line width) and a
 * segmented meter with its legend (the fill and the marker). The charts are
 * the public ones the blocks draw, on static data.
 */
const { t } = useI18n();
const s = (key: string): string => t(`dms.mockup.design_system.sample_${key}`);

const WEEKS = ["W1", "W2", "W3", "W4", "W5"] as const;
const ORDERS = [18, 26, 22, 31, 28] as const;
const RETURNS = [6, 9, 5, 8, 7] as const;
const TREND = [12, 15, 14, 19, 17, 24, 22, 28] as const;
const COLUMN_HEIGHT = "180px";
const DONUT_HEIGHT = "180px";

const columns = computed(() => [
  {
    name: s("chart_orders"),
    data: WEEKS.map((week, index) => ({ x: week, y: ORDERS[index] ?? 0 })),
  },
  {
    name: s("chart_returns"),
    data: WEEKS.map((week, index) => ({ x: week, y: RETURNS[index] ?? 0 })),
  },
]);
const shares = computed(() => [
  { label: s("chart_paid"), value: 62 },
  { label: s("chart_pending"), value: 24 },
  { label: s("chart_late"), value: 14 },
]);
const segments = computed(() => [
  { value: 62, tone: "primary" as const, label: s("chart_paid") },
  { value: 24, tone: "soft" as const, label: s("chart_pending") },
  { value: 14, tone: "neutral" as const, label: s("chart_late") },
]);
</script>

<template>
  <div
    class="grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2"
    data-dms-chart-sample
  >
    <DmsChartBlock
      class="min-w-0"
      type="column"
      component-id="dms-design-chart-column"
      page-id="dms-design-system"
      :height="COLUMN_HEIGHT"
      :static-dataset="columns"
      data-dms-chart-sample-part="column"
    />
    <DmsChartBlock
      class="min-w-0"
      type="donut"
      component-id="dms-design-chart-donut"
      page-id="dms-design-system"
      :height="DONUT_HEIGHT"
      legend-position="bottom"
      :static-dataset="shares"
      data-dms-chart-sample-part="donut"
    />
    <div
      class="flex min-w-0 flex-col gap-1 sm:col-span-2"
      data-dms-chart-sample-part="sparkline"
    >
      <span class="text-muted text-xs">{{ s("chart_trend") }}</span>
      <div class="h-10 w-full">
        <DmsSparklineChart
          :values="[...TREND]"
          :aria-label="s('chart_trend')"
        />
      </div>
    </div>
    <DmsMeterBar
      class="sm:col-span-2"
      :label="s('chart_share')"
      :segments="segments"
      legend
      size="md"
      data-dms-chart-sample-part="meter"
    />
  </div>
</template>
