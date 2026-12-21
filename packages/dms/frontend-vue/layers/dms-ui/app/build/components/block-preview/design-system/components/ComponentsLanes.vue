<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import { computed, inject, useTemplateRef } from "vue";
import { COMPONENTS_PROJECT } from "../../../../composables/block-preview/componentsProject";
import {
  LANE_COLUMN_GAP,
  LANE_WIDTH,
  laneColumns,
} from "../../../../composables/block-preview/componentsLanes";
import type { ComponentsCanvas } from "../../../../composables/block-preview/useComponentsCanvas";
import type { CardReach } from "../../../../utils/canvasReach";
import type { ComponentCard as Card } from "../../../../utils/designComposition";
import type {
  RegistryVariant,
  SampleState,
} from "../../../../utils/designRegistry";
import { atomKey } from "../../../../utils/atomKey";
import type { ProjectComposition } from "../../../../utils/projectCompositions";
import ComponentCard from "./ComponentCard.vue";
import ProjectCompositionGrid from "./ProjectCompositionGrid.vue";

/**
 * The lanes of the Components canvas's world, after the board's column (see
 * `laneColumns`): a lane per level, atoms, molecules, organisms, then the
 * project's own, each card at its natural size under the lane's title and
 * count. A click selects what it lands on and leaves the camera where it is:
 * a card, or the row of the variant whose sample was clicked. Each resize of
 * a column is reported, for the cards to be measured again.
 */
const props = defineProps<{
  canvas: ComponentsCanvas;
  pagesOf: (card: Card) => number;
  /** What a hovered "Apply to" choice would change, by card, else none. */
  reach: ReadonlyMap<string, CardReach> | undefined;
  /** The cell the keyboard is on in the selected card, `atom:variant:state`. */
  focusedCell: string | undefined;
}>();
const emit = defineEmits<{ resize: [] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const project = inject(COMPONENTS_PROJECT, undefined);
const compositions = computed(() => project?.compositions.value ?? []);
const usedOf = (composition: ProjectComposition): number =>
  project?.usedOf(composition) ?? 0;
const columns = computed(() => laneColumns(props.canvas.cards.value.list));
const selected = computed(() => props.canvas.selected.value);
const selectedVariant = computed(() =>
  selected.value?.variant
    ? atomKey(selected.value.variant.atom, selected.value.variant.variant)
    : undefined,
);

useResizeObserver(useTemplateRef<HTMLElement[]>("column"), () =>
  emit("resize"),
);

function select(
  card: Card,
  pick?: { variant: RegistryVariant; state: SampleState } | { sample: string },
): void {
  props.canvas.select({ card: card.id, ...pick }, { reveal: false });
}
</script>

<template>
  <div
    v-for="(column, index) in columns"
    ref="column"
    :key="index"
    class="dms-components-column absolute top-0 flex flex-col"
    :style="{ left: `${column.left}px` }"
  >
    <section
      v-for="entry in column.lanes"
      :key="entry.lane"
      class="relative flex items-start"
      :style="{ columnGap: `${LANE_COLUMN_GAP}px` }"
      :data-dms-components-lane="entry.lane"
    >
      <div
        v-for="(chunk, at) in entry.chunks"
        :key="at"
        class="flex flex-col gap-32"
        :style="{ width: `${LANE_WIDTH[entry.lane]}px` }"
      >
        <template v-for="card in chunk" :key="card.id">
          <ProjectCompositionGrid
            v-if="card.id === 'compositions' && compositions.length"
            :compositions="compositions"
            :reach="reach"
            :selected="selected?.composition"
            :used-of="usedOf"
            @select="project?.select($event)"
          />
          <ComponentCard
            v-else
            :card="card"
            :pages="pagesOf(card)"
            :variant="selectedVariant"
            :tab="canvas.shown.value.get(card.id)"
            :focused-cell="selected?.card === card.id ? focusedCell : undefined"
            :is-selected="selected?.card === card.id"
            :reach="reach?.get(card.id)"
            @select="select(card, $event)"
          />
        </template>
      </div>
      <h2
        class="dms-components-lane-title text-highlighted absolute bottom-full left-0 flex origin-bottom-left items-baseline gap-2 overflow-hidden text-sm font-semibold"
        :style="{
          maxWidth: `calc(${column.width}px * var(--dms-zoom, 1))`,
        }"
        :title="t(`${K}.lane_${entry.lane}`)"
        :data-dms-components-lane-title="entry.lane"
        data-dms-canvas-label
      >
        <span class="min-w-0 truncate">
          {{ t(`${K}.lane_${entry.lane}`) }}
        </span>
        <span class="text-dimmed shrink-0 text-xs font-normal">
          {{
            entry.lane === "project" ? compositions.length : entry.cards.length
          }}
        </span>
      </h2>
    </section>
  </div>
</template>

<style scoped>
.dms-components-column {
  gap: calc(var(--spacing) * 80);
}

.dms-components-lane-title {
  transform: translateY(calc(-34px / var(--dms-zoom, 1)))
    scale(calc(1 / var(--dms-zoom, 1)));
  white-space: nowrap;
}
</style>
