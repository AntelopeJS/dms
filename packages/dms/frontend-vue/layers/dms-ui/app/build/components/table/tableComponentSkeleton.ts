import { computed, type Ref } from "vue";
import type { PaginationState } from "@tanstack/vue-table";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from "../../composables/table/constants";

const SKELETON_TOTAL_FADE = 0.7;
const SKELETON_WIDTHS: readonly [string, ...string[]] = [
  "62%",
  "48%",
  "70%",
  "54%",
  "40%",
];

const skeletonWidth = (rowIndex: number, columnIndex: number): string =>
  SKELETON_WIDTHS[(rowIndex + columnIndex) % SKELETON_WIDTHS.length] ??
  SKELETON_WIDTHS[0];

/** The rows drawn while the first page loads: one per row of the page, fading downwards. */
export function useTableComponentSkeleton(
  paginationState: Readonly<Ref<PaginationState>>,
) {
  const skeletonRowCount = computed(() =>
    Math.min(
      paginationState.value.pageSize || DEFAULT_PAGE_SIZE,
      MAX_PAGE_SIZE,
    ),
  );
  const skeletonRowOpacity = (rowIndex: number): number =>
    1 - ((rowIndex - 1) * SKELETON_TOTAL_FADE) / skeletonRowCount.value;
  return { skeletonRowCount, skeletonRowOpacity, skeletonWidth };
}
