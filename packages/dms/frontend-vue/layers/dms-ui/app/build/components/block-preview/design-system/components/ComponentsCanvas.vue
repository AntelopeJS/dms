<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import {
  computed,
  inject,
  nextTick,
  onMounted,
  provide,
  toRef,
  useTemplateRef,
  watch,
} from "vue";
import { COMPONENT_PREVIEWS } from "../../../../composables/block-preview/componentPreviews";
import type { ComponentSamples } from "../../../../composables/block-preview/useComponentSamples";
import { createMountQueue } from "../../../../utils/mountQueue";
import { useCanvasGestures } from "../../../../composables/block-preview/useCanvasGestures";
import type { ReachTest } from "../../../../composables/block-preview/componentsReach";
import { COMPONENTS_PROJECT } from "../../../../composables/block-preview/componentsProject";
import type { ComponentsCanvas } from "../../../../composables/block-preview/useComponentsCanvas";
import { useComponentsFocus } from "../../../../composables/block-preview/useComponentsFocus";
import { injectDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import {
  cardsOfModule,
  type ComponentCard as Card,
  type CompositionChain,
} from "../../../../utils/designComposition";
import type {
  RegistryVariant,
  SampleState,
} from "../../../../utils/designRegistry";
import { atomKey } from "../../../../utils/designComponents";
import { compositionMarks } from "../../../../utils/compositionMarks";
import { focusByPointer } from "../../../../utils/pointerFocus";
import type { ProjectComposition } from "../../../../utils/projectCompositions";
import ComponentCard from "./ComponentCard.vue";
import ProjectCompositionGrid from "./ProjectCompositionGrid.vue";
import CompositionLinks from "./CompositionLinks.vue";

/**
 * The Components mode's canvas, the Overview's camera and gestures: a lane
 * per level, atoms, molecules, organisms, then the project's own, each card
 * at its natural size. A click selects what it lands on and the camera fits
 * it: a card, or the row of the variant whose sample was clicked. The arrows
 * walk the cells of an atom card, then the cards; Enter goes into an atom's
 * card, Escape climbs back to it, then to the whole canvas. Enter on any
 * other card or on a cell, or a double click on a card, asks for Focus.
 * While a choice of "Apply to" is hovered, each card tints what it would
 * change, in place of the links of the chain, and how much of it is off
 * screen is reported, for the inspector to offer a fit.
 */
const props = defineProps<{
  canvas: ComponentsCanvas;
  /** The chain of the card hovered, else the one selected. */
  chain: CompositionChain | undefined;
  /** The card the chain is of. */
  focused: string | undefined;
  pagesOf: (card: Card) => number;
  /** What a hovered "Apply to" choice would change, else none. */
  reach: ReachTest | undefined;
  /** Focus shows over the canvas: the canvas takes no gesture meanwhile, Space included. */
  isCovered: boolean;
  /** What the block cards draw their live previews with. */
  samples: ComponentSamples;
}>();
const hovered = defineModel<string | undefined>("hovered");
/** How many elements a hovered "Apply to" choice would change are off screen. */
const offscreen = defineModel<number>("offscreen", { default: 0 });
const emit = defineEmits<{ focus: [card: string, byPointer: boolean] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const surface = injectDesignSurface();
const reachTint = computed(() => ({
  "--dms-reach-tint": surface.binding.value.class.dark ? "16%" : "20%",
}));

const COLUMN_GAP = 200;
/** The width of one column of cards in each lane; a long lane takes several. */
const LANE_WIDTH: Record<Card["lane"], number> = {
  atom: 40 * 16,
  molecule: 27 * 16,
  organism: 40 * 16,
  project: (5 * 34 + 4 * 4) * 16,
};
/** How many cards a column of a lane holds before the lane starts another. */
const LANE_ROWS = 8;
/** The room between two columns of one lane. */
const LANE_COLUMN_GAP = 64;
const LANES: readonly Card["lane"][] = [
  "atom",
  "molecule",
  "organism",
  "project",
];
/** Below this zoom every card shows its name tile in place of its components and its label. */
const TILE_ZOOM = 0.35;
const project = inject(COMPONENTS_PROJECT, undefined);
const compositions = computed(() => project?.compositions.value ?? []);
const marks = computed(
  () =>
    new Map(
      compositions.value.map((entry) => [
        entry.name,
        compositionMarks(entry.tree),
      ]),
    ),
);
const isTile = computed(() => props.canvas.camera.value.zoom < TILE_ZOOM);
const usedOf = (composition: ProjectComposition): number =>
  project?.usedOf(composition) ?? 0;
const shown = computed(() =>
  cardsOfModule(props.canvas.cards.value, props.canvas.module.value),
);
const columns = computed(() => {
  const lanes = LANES.map((lane) => {
    const cards = props.canvas.cards.value.list.filter(
      (card) =>
        card.lane === lane && (!shown.value || shown.value.has(card.id)),
    );
    const across =
      lane === "project" ? 1 : Math.max(1, Math.ceil(cards.length / LANE_ROWS));
    const rows = Math.max(1, Math.ceil(cards.length / across));
    const chunks = Array.from({ length: across }, (_, at) =>
      cards.slice(at * rows, (at + 1) * rows),
    );
    const width = across * LANE_WIDTH[lane] + (across - 1) * LANE_COLUMN_GAP;
    return { lane, cards, chunks, width };
  });
  return lanes.map((entry, index) => ({
    width: entry.width,
    left: lanes
      .slice(0, index)
      .reduce((sum, lane) => sum + lane.width + COLUMN_GAP, 0),
    lanes: [entry],
  }));
});

const viewport = useTemplateRef<HTMLElement>("viewport");
provide(COMPONENT_PREVIEWS, {
  sampleOf: (type) => props.samples.byType.value.get(type),
  blockTypes: props.samples.blockTypes,
  root: viewport,
  isTile,
  queue: createMountQueue(),
});
const world = useTemplateRef<HTMLElement>("world");
const focus = useComponentsFocus({
  canvas: props.canvas,
  world,
  reach: toRef(props, "reach"),
  marksOf: (name) => marks.value.get(name) ?? [],
  open: (card) => emit("focus", card, false),
});
const {
  isSpaceHeld,
  panning,
  startPan,
  onPointerMove,
  stopPanning,
  onKeydown,
} = useCanvasGestures({
  viewport,
  world,
  camera: props.canvas,
  isOpen: computed(() => props.canvas.isOpen.value && !props.isCovered),
  takesFocus: false,
});

const selected = computed(() => props.canvas.selected.value);
const selectedVariant = computed(() =>
  selected.value?.variant
    ? atomKey(selected.value.variant.atom, selected.value.variant.variant)
    : undefined,
);
const reached = computed(() => focus.reached.value);
watch(
  focus.offscreen,
  (count) => {
    offscreen.value = count;
  },
  { immediate: true },
);
defineExpose({
  fitReach: focus.fitReach,
  reached: focus.reached,
  /** Gives the canvas the keyboard, so the arrows walk its cards. */
  focus: (byPointer = false) => {
    if (byPointer) focusByPointer(viewport.value);
    else viewport.value?.focus({ preventScroll: true });
  },
});

const columnElements = useTemplateRef<HTMLElement[]>("column");
useResizeObserver(columnElements, focus.measure);
onMounted(() => {
  nextTick(focus.measure).catch(() => undefined);
});

function select(
  card: Card,
  pick?: { variant: RegistryVariant; state: SampleState },
): void {
  props.canvas.select({ card: card.id, ...pick });
}

function onKey(event: KeyboardEvent): void {
  if (!focus.onKey(event)) onKeydown(event);
}

function onPointerDown(event: PointerEvent): void {
  focusByPointer(viewport.value);
  if (startPan(event)) return;
  if (event.target === viewport.value || event.target === world.value) {
    props.canvas.select(undefined);
  }
}

function onDoubleClick(event: MouseEvent): void {
  const card =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-dms-component-card]")
      : null;
  const id = card?.dataset.dmsComponentCard;
  if (id) emit("focus", id, true);
}

function isDimmed(card: Card): boolean {
  if (reached.value) return !reached.value.cards.has(card.id);
  const chain = props.chain;
  return (
    !!chain &&
    props.focused !== card.id &&
    !chain.below.has(card.id) &&
    !chain.above.has(card.id)
  );
}
</script>

<template>
  <div
    ref="viewport"
    tabindex="0"
    role="region"
    class="bg-muted absolute inset-0 touch-none overflow-clip outline-none select-none"
    :aria-label="t(`${K}.canvas_label`)"
    :class="surface.binding.value.class"
    :style="surface.binding.value.style"
    data-dms-components-viewport
    data-dms-design-components
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="stopPanning"
    @pointercancel="stopPanning"
    @keydown="onKey"
    @dblclick="onDoubleClick"
  >
    <div
      ref="world"
      class="dms-components-world absolute top-0 left-0 origin-top-left"
      :data-tile="isTile || undefined"
      :style="reachTint"
      data-dms-components-world
      data-dms-design-surface
    >
      <CompositionLinks
        :frames="canvas.frames.value"
        :links="canvas.cards.value.links"
        :lit="reached ? undefined : chain?.links"
      />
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
                :reach="reached?.cards"
                :selected="selected?.composition"
                :used-of="usedOf"
                @select="project?.select($event)"
              />
              <ComponentCard
                v-else
                :card="card"
                :pages="pagesOf(card)"
                :variant="selectedVariant"
                :focused-cell="
                  selected?.card === card.id ? focus.focusedCell() : undefined
                "
                :is-selected="selected?.card === card.id"
                :is-linked="
                  !reached &&
                  !!chain &&
                  (chain.below.has(card.id) || chain.above.has(card.id))
                "
                :reach="reached?.cards.get(card.id)"
                :is-dimmed="isDimmed(card)"
                @select="select(card, $event)"
                @hover="hovered = $event ? card.id : undefined"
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
                entry.lane === "project"
                  ? compositions.length
                  : entry.cards.length
              }}
            </span>
          </h2>
        </section>
      </div>
    </div>
    <div
      v-if="isSpaceHeld || panning"
      class="absolute inset-0 z-40"
      :class="panning ? 'cursor-grabbing' : 'cursor-grab'"
    />
  </div>
</template>

<style scoped>
.dms-components-world[data-tile]
  :deep([data-dms-canvas-label]:not([data-dms-components-lane-title])),
.dms-components-world[data-tile] :deep([data-dms-canvas-mark]),
.dms-components-world:not([data-tile]) :deep([data-dms-canvas-tile]) {
  display: none;
}

.dms-components-world[data-tile] :deep([data-reached] [data-dms-canvas-tile]) {
  background: color-mix(
    in oklab,
    var(--ui-primary) var(--dms-reach-tint),
    var(--ui-bg)
  );
  color: var(--ui-primary);
}

.dms-components-world {
  --dms-line: calc(1px / var(--dms-zoom, 1));
}

.dms-components-column {
  gap: calc(var(--spacing) * 80);
}

.dms-components-lane-title {
  transform: translateY(calc(-34px / var(--dms-zoom, 1)))
    scale(calc(1 / var(--dms-zoom, 1)));
  white-space: nowrap;
}
</style>
