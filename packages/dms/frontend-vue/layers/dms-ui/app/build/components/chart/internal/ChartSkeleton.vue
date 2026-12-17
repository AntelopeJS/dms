<script setup lang="ts">
/**
 * The chart-shaped placeholder of a chart that is not drawn yet: ghost
 * columns on a baseline for an axis chart, a ring for a circular one. It
 * takes the exact frame height of the drawn chart, so the swap moves nothing.
 */
interface ChartSkeletonProps {
  /** Frame height of the drawn chart, as a CSS length. */
  height: string;
  /** Donut, pie or radial bar: a ring instead of columns. */
  circular?: boolean;
}

const props = withDefaults(defineProps<ChartSkeletonProps>(), {
  circular: false,
});

const GHOST_BAR_HEIGHTS = [38, 52, 46, 64, 58, 72, 66, 80, 74, 88, 70, 92];
const PERCENT_UNIT = "%";

const RING_SIZE = "min(78%, 16rem)";
const RING_HOLE_MASK =
  "radial-gradient(circle, transparent 54%, var(--ui-bg) calc(54% + 1px))";

const { t } = useI18n();
</script>

<template>
  <div
    v-if="props.circular"
    class="grid place-items-center"
    :style="{ height: props.height }"
    aria-busy="true"
  >
    <USkeleton
      :aria-label="t('dms.a11y.loading')"
      class="rounded-pill aspect-square"
      :style="{
        height: RING_SIZE,
        maskImage: RING_HOLE_MASK,
        WebkitMaskImage: RING_HOLE_MASK,
      }"
    />
  </div>
  <div
    v-else
    class="border-b-thin flex items-end gap-2.5 border-(--dms-chart-grid) px-1.5"
    :style="{ height: props.height }"
    aria-busy="true"
  >
    <USkeleton
      v-for="(barHeight, index) in GHOST_BAR_HEIGHTS"
      :key="index"
      :aria-label="t('dms.a11y.loading')"
      class="flex-1 rounded-t-sm rounded-b-none"
      :style="{ height: `${barHeight}${PERCENT_UNIT}` }"
    />
  </div>
</template>
