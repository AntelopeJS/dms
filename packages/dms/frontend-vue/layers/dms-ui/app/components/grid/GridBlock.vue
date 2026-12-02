<script setup lang="ts">
import { useId } from "vue";
import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";
import {
  GRID_CONTEXT,
  GRID_DECLARED_COLUMNS,
  type GridContext,
  type GridDeclaredColumns,
} from "./constants";
import {
  GRID_DEFAULT_GAP,
  GRID_DEFAULT_MIN_COLUMN_WIDTH,
  gridColumnsTemplate,
  gridResponsiveStyles,
  gridScopeId,
  GridResponsiveStyle,
} from "./columns";
import { cssLength } from "../../build/utils/renderSafety";

interface GridProps extends DefaultComponentProps {
  gap?: string;
  minColumnWidth?: string;
}

const props = withDefaults(defineProps<GridProps>(), {
  gap: GRID_DEFAULT_GAP,
  minColumnWidth: GRID_DEFAULT_MIN_COLUMN_WIDTH,
});

const gap = computed(() => cssLength(props.gap) ?? GRID_DEFAULT_GAP);
const minColumnWidth = computed(
  () => cssLength(props.minColumnWidth) ?? GRID_DEFAULT_MIN_COLUMN_WIDTH,
);

/**
 * Keyed by row rather than appended to: a list that only grows keeps counting
 * rows that have gone and widths that were never asked for, so the grid ends up
 * reserving columns nothing fills.
 */
const rowColumnCounts = ref(new Map<symbol, number>());

const declared = inject<GridDeclaredColumns | null>(
  GRID_DECLARED_COLUMNS,
  null,
);
const declaredColumns = computed(() =>
  declared && declared.componentId === props.componentId
    ? declared.columns.value
    : 0,
);

const maxColumns = computed(() => {
  const counts = [...rowColumnCounts.value.values(), declaredColumns.value];
  return Math.max(1, ...counts);
});

provide<GridContext>(GRID_CONTEXT, {
  setRowColumnCount: (row: symbol, columnCount: number) => {
    rowColumnCounts.value.set(row, columnCount);
  },
  dropRow: (row: symbol) => {
    rowColumnCounts.value.delete(row);
  },
  maxColumns,
  gap,
  minColumnWidth,
});

const columnsTemplate = computed(() =>
  gridColumnsTemplate(maxColumns.value, gap.value, minColumnWidth.value),
);

const scope = gridScopeId(props.componentId || useId());
const responsiveStyles = computed(() =>
  gridResponsiveStyles(
    scope,
    maxColumns.value,
    gap.value,
    minColumnWidth.value,
  ),
);

const gridStyle = computed(() => ({
  display: "grid",
  gridTemplateColumns: columnsTemplate.value,
  gap: gap.value,
  width: "100%",
  containerType: "inline-size",
  containerName: scope,
}));
</script>

<template>
  <div :style="gridStyle" :data-dms-grid="scope">
    <slot />
    <GridResponsiveStyle :css="responsiveStyles" />
  </div>
</template>
