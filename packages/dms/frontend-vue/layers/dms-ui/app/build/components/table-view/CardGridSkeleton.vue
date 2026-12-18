<script setup lang="ts">
import { MAX_PAGE_SIZE } from "../../composables/table/constants";
import {
  CARD_GRID_CLASS,
  DEFAULT_CARD_MIN_WIDTH,
  cardGridStyle,
} from "../../composables/table-view/utils/card";
import { cssLength } from "../../utils/renderSafety";

/**
 * Placeholder of a table view card grid while its first page loads: cards
 * built like the cards display's (same frame, same line boxes), so nothing
 * moves when the real ones land.
 */
interface CardGridSkeletonProps {
  /** Cards drawn: the rows the page will list (capped). */
  count: number;
  /** Fields in each card's grid. */
  fields: number;
  /** Size classes of a field label, to match the real card's line box. */
  labelClass?: string;
  /** The narrowest card, a CSS length: the table's `card.minWidth`. */
  minWidth?: string;
  /**
   * The height of a card, a CSS length: the table's `card.skeletonHeight`,
   * for a custom card taller than the built-in one.
   */
  cardHeight?: string;
}

const props = withDefaults(defineProps<CardGridSkeletonProps>(), {
  minWidth: DEFAULT_CARD_MIN_WIDTH,
  labelClass: "text-2xs leading-tight",
});

const MAX_CARD_COUNT = MAX_PAGE_SIZE;
const cardCount = computed(() =>
  Math.max(1, Math.min(props.count, MAX_CARD_COUNT)),
);

const { t } = useI18n();
</script>

<template>
  <div
    aria-hidden="true"
    :class="CARD_GRID_CLASS"
    :style="cardGridStyle(props.minWidth, cardCount)"
  >
    <div
      v-for="n in cardCount"
      :key="n"
      class="border-default @container rounded-(--dms-radius-card) border-(length:--dms-card-border-width) bg-(--ui-bg) p-3.5 text-xs"
      :style="{ minHeight: cssLength(props.cardHeight) }"
    >
      <div class="flex items-center gap-2.5">
        <USkeleton
          :aria-label="t('dms.a11y.loading')"
          class="size-7 shrink-0 rounded-md"
        />
        <div class="min-w-0 flex-1">
          <div class="text-md">
            <USkeleton
              :aria-label="t('dms.a11y.loading')"
              class="inline-block h-3 w-3/5 align-middle"
            />
          </div>
          <div class="text-2xs font-label">
            <USkeleton
              :aria-label="t('dms.a11y.loading')"
              class="inline-block h-2 w-2/5 align-middle"
            />
          </div>
        </div>
      </div>
      <div
        class="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 max-sm:@max-[16rem]:grid-cols-1"
      >
        <div v-for="field in props.fields" :key="field" class="min-w-0">
          <div :class="['font-label', props.labelClass]">
            <USkeleton
              :aria-label="t('dms.a11y.loading')"
              class="inline-block h-2 w-1/2 align-middle"
            />
          </div>
          <div class="mt-0.5">
            <USkeleton
              :aria-label="t('dms.a11y.loading')"
              class="inline-block h-2.5 w-4/5 align-middle"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
