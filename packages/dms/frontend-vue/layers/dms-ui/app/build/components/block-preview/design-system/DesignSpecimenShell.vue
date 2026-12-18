<script setup lang="ts">
import { computed } from "vue";
import DesignSidebarSample from "./components/DesignSidebarSample.vue";
import DesignSurfaceAtoms from "./components/DesignSurfaceAtoms.vue";

/**
 * The settings of a design that colours, shape and type do not show, drawn
 * with the real components on fixed data: the canvas with its gradient layer
 * and the translucent surfaces on it, the sidebar with its active row, a stat
 * card with its icon well, a card with its controls, and a two-series column
 * chart with its legend. It reads the variables and the atom rules of the
 * board around it, so a preset shows its shell, surfaces, controls and charts
 * before it is applied. Its content is inert, so a click opens the region's
 * section.
 */
const { t } = useI18n();
const s = (key: string): string => t(`dms.mockup.design_system.sample_${key}`);

const WEEKS = ["W1", "W2", "W3", "W4", "W5"] as const;
const ORDERS = [18, 26, 22, 31, 28] as const;
const RETURNS = [6, 9, 5, 8, 7] as const;
const REVENUE = 48200;
const CHART_HEIGHT = "140px";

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
</script>

<template>
  <DesignSurfaceAtoms>
    <section
      class="dms-canvas overflow-hidden rounded-xl bg-scroll"
      data-dms-design-group="style"
      data-dms-design-shell
    >
      <div class="flex flex-col @2xl:flex-row" inert>
        <DesignSidebarSample class="shrink-0 @2xl:w-48" />
        <div class="flex min-w-0 flex-1 flex-col gap-3 p-4">
          <DmsKpiCard
            variant="stat"
            icon="i-ph-currency-circle-dollar"
            :title="s('kpi_revenue')"
            :static-value="REVENUE"
            component-id="dms-design-shell-kpi"
            page-id="dms-design-system"
          />
          <DmsCardPanel :title="s('card_title')">
            <div class="flex flex-wrap items-center gap-2">
              <UButton
                color="primary"
                icon="i-ph-plus"
                :label="s('button_primary')"
              />
              <UButton
                color="neutral"
                variant="outline"
                icon="i-ph-plus"
                :label="s('button_neutral')"
              />
              <UInput
                class="min-w-32 flex-1"
                :placeholder="s('surface_input')"
                :aria-label="s('surface_input')"
              />
              <UBadge :label="s('status_online')" />
            </div>
          </DmsCardPanel>
          <DmsChartBlock
            type="column"
            component-id="dms-design-shell-chart"
            page-id="dms-design-system"
            :height="CHART_HEIGHT"
            :static-dataset="columns"
          />
        </div>
      </div>
    </section>
  </DesignSurfaceAtoms>
</template>
