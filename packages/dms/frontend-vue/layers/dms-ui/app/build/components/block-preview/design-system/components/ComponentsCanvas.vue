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
  type VNode,
} from "vue";
import {
  COMPONENT_PREVIEWS,
  PREVIEW_TILE_ZOOM,
} from "../../../../composables/block-preview/componentPreviews";
import type { ComponentSamples } from "../../../../composables/block-preview/useComponentSamples";
import { createMountQueue } from "../../../../utils/mountQueue";
import type { ReachTest } from "../../../../composables/block-preview/componentsReach";
import { COMPONENTS_PROJECT } from "../../../../composables/block-preview/componentsProject";
import type { ComponentsCanvas } from "../../../../composables/block-preview/useComponentsCanvas";
import { useComponentsFocus } from "../../../../composables/block-preview/useComponentsFocus";
import {
  DESIGN_BOARD_SELECTED,
  useDesignBoardFrame,
} from "../../../../composables/block-preview/useDesignBoardFrame";
import type { HealthFocus } from "../../../../composables/block-preview/useDesignHealth";
import { SPACE_PANS_ATTRIBUTE } from "../../../../composables/block-preview/useMockupViewerTool";
import {
  injectDesignSurface,
  useSurfaceStyleRule,
} from "../../../../composables/block-preview/useDesignSurface";
import type {
  ComponentCard as Card,
  CompositionChain,
} from "../../../../utils/designComposition";
import type {
  RegistryVariant,
  SampleState,
} from "../../../../utils/designRegistry";
import { atomKey } from "../../../../utils/atomKey";
import { compositionMarks } from "../../../../utils/compositionMarks";
import {
  CANVAS_CHROME_SELECTOR,
  isPanPress,
} from "../../../../../components/flow-canvas/useCanvasInput";
import type { CanvasTool } from "../../../../../components/flow-canvas/useCanvasTool";
import { focusByPointer } from "../../../../utils/pointerFocus";
import type { ProjectComposition } from "../../../../utils/projectCompositions";
import MockupCanvas from "../../MockupCanvas.vue";
import MockupOverviewMinimap from "../../MockupOverviewMinimap.vue";
import ComponentCard from "./ComponentCard.vue";
import ProjectCompositionGrid from "./ProjectCompositionGrid.vue";
import CompositionLinks from "./CompositionLinks.vue";

/**
 * The Design system tab's canvas, drawn on the mockup's (`MockupCanvas`),
 * read from left to right: the design system's board, in a column of
 * {@link BOARD_WIDTH} at the world's origin that its `board` slot fills (its
 * `status` slot takes that place while the board is not drawn), then a lane
 * per level, atoms, molecules, organisms, then the project's own, each card
 * at its natural size. The camera shows all of it the first time the tab
 * opens and on a fit, with the minimap in the bottom right corner, above the
 * toolbar's row so it never covers its zoom and fit, while Focus is not over
 * the canvas; a "Go to" of the Health panel moves it to the role
 * card of the board it names. A click selects what it lands on and leaves the
 * camera where it is: a card, or the row of the variant whose sample was
 * clicked; a press on bare canvas, off every card and control, the board's
 * bare area included, clears the selection. The board is outlined as a
 * selected card is from a click on it, which opens the settings of the design
 * system, until they fold or a card is selected. The arrows walk the cells of an
 * atom card, then the cards; Enter goes into an atom's card, Escape climbs
 * back to it, then to the whole canvas. Enter on any other card or on a cell,
 * or a double click on a card, asks for Focus. While a choice of "Apply to"
 * is hovered, each card tints what it would change, in place of the links of
 * the chain, and how much of it is off screen is reported, for the inspector
 * to offer a fit. The `screen` slot floats over the canvas at its own size.
 * The zoom's `--dms-zoom` and `--dms-line` reach the labels and the cards'
 * frames, never the board's frame or a card's surface, so a zoom step
 * restyles the few elements kept at their screen size and no element that
 * declares the design's variables: under such an element, Chrome restyles
 * every descendant at each step on some page loads.
 */
const props = defineProps<{
  canvas: ComponentsCanvas;
  /** The chain of the card selected. */
  chain: CompositionChain | undefined;
  pagesOf: (card: Card) => number;
  /** What a hovered "Apply to" choice would change, else none. */
  reach: ReachTest | undefined;
  /** The viewer's tool: a left drag pans while its Hand is chosen or Space is held. */
  tool: CanvasTool;
  /** Focus shows over the canvas: the canvas takes no input meanwhile. */
  isCovered: boolean;
  /** What the block cards draw their live previews with. */
  samples: ComponentSamples;
  /** The role card of the board a "Go to" of the Health panel brings into view. */
  boardFocus?: HealthFocus;
}>();
defineSlots<{
  /** The design system's board, once it is loaded: it fills its column of the world. */
  board?: () => VNode[];
  /** What takes the board's place while the board is not drawn: its loading or its failure. */
  status?: () => VNode[];
  /** What floats over the canvas, unscaled, besides the minimap. */
  screen?: () => VNode[];
}>();
/** How many elements a hovered "Apply to" choice would change are off screen. */
const offscreen = defineModel<number>("offscreen", { default: 0 });
const emit = defineEmits<{ focus: [card: string, byPointer: boolean] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const surface = injectDesignSurface();
const isBoardSelected = inject(DESIGN_BOARD_SELECTED, undefined);
useSurfaceStyleRule(
  "[data-dms-components-world] :is([data-dms-component-card-body], [data-dms-component-card-frame])",
);
const reachTint = computed(() => ({
  "--dms-reach-tint": surface.binding.value.class.dark ? "16%" : "20%",
}));

/** The cards are drawn to look at: Space over their buttons holds the Hand. */
const SPACE_PANS = { [SPACE_PANS_ATTRIBUTE]: "" };
/** What a press keeps the selection on: a card or composition, the canvas chrome, or a control. Anywhere else is bare canvas. */
const OWN_PRESS = `[data-dms-component-card], ${CANVAS_CHROME_SELECTOR}, button, a, input, textarea, select, [role="button"]`;
const COLUMN_GAP = 200;
/** The width of the board's column at the world's origin, which the lanes start after: 68 rem. */
const BOARD_WIDTH = 68 * 16;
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
const isTile = computed(
  () => props.canvas.camera.value.zoom < PREVIEW_TILE_ZOOM,
);
const usedOf = (composition: ProjectComposition): number =>
  project?.usedOf(composition) ?? 0;
const columns = computed(() => {
  const lanes = LANES.map((lane) => {
    const cards = props.canvas.cards.value.list.filter(
      (card) => card.lane === lane,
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
      .reduce(
        (sum, lane) => sum + lane.width + COLUMN_GAP,
        BOARD_WIDTH + COLUMN_GAP,
      ),
    lanes: [entry],
  }));
});

const mockupCanvas =
  useTemplateRef<InstanceType<typeof MockupCanvas>>("mockupCanvas");
const viewport = computed(() => mockupCanvas.value?.viewport ?? null);
provide(COMPONENT_PREVIEWS, {
  samplesOf: (card) => props.samples.byCard.value.get(card.id) ?? [],
  blockTypes: props.samples.blockTypes,
  root: viewport,
  isTile,
  queue: createMountQueue(),
});
const world = useTemplateRef<HTMLElement>("world");
useDesignBoardFrame({
  canvas: props.canvas,
  frame: useTemplateRef<HTMLElement>("board"),
  focus: toRef(props, "boardFocus"),
});
const focus = useComponentsFocus({
  canvas: props.canvas,
  world,
  reach: toRef(props, "reach"),
  marksOf: (name) => marks.value.get(name) ?? [],
  open: (card) => emit("focus", card, false),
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
  pick?: { variant: RegistryVariant; state: SampleState } | { sample: string },
): void {
  props.canvas.select({ card: card.id, ...pick }, { reveal: false });
}

function onPointerDown(event: PointerEvent): void {
  focusByPointer(viewport.value);
  if (isPanPress(event, props.tool)) return;
  if (event.target instanceof Element && !event.target.closest(OWN_PRESS)) {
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
</script>

<template>
  <MockupCanvas
    ref="mockupCanvas"
    class="absolute inset-0"
    :camera="canvas"
    :tool="tool"
    :label="t(`${K}.board_canvas_label`)"
    :is-open="canvas.isOpen.value && !isCovered"
    :claims-key="focus.onKey"
    :takes-focus="false"
    data-dms-components-viewport
    data-dms-design-components
    data-dms-design-canvas
    @pointerdown="onPointerDown"
    @dblclick="onDoubleClick"
  >
    <div
      ref="world"
      class="dms-components-world absolute top-0 left-0"
      :data-tile="isTile || undefined"
      :style="reachTint"
      data-dms-components-world
      v-bind="SPACE_PANS"
    >
      <div
        v-if="$slots.board"
        ref="board"
        class="absolute top-0 left-0"
        :style="{ width: `${BOARD_WIDTH}px` }"
        data-dms-design-frame
      >
        <slot name="board" />
      </div>
      <span
        v-if="$slots.board && isBoardSelected && canvas.board.value"
        class="dms-board-frame pointer-events-none absolute top-0 left-0 rounded-2xl"
        :style="{
          width: `${canvas.board.value.rect.width}px`,
          height: `${canvas.board.value.rect.height}px`,
        }"
        aria-hidden="true"
        data-dms-design-board-outline
      />
      <div
        v-else-if="$slots.status"
        class="absolute top-0 left-0"
        :style="{ width: `${BOARD_WIDTH}px` }"
      >
        <slot name="status" />
      </div>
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
                :tab="canvas.shown.value.get(card.id)"
                :focused-cell="
                  selected?.card === card.id ? focus.focusedCell() : undefined
                "
                :is-selected="selected?.card === card.id"
                :reach="reached?.cards.get(card.id)"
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
                entry.lane === "project"
                  ? compositions.length
                  : entry.cards.length
              }}
            </span>
          </h2>
        </section>
      </div>
    </div>
    <template #screen>
      <slot name="screen" />
      <MockupOverviewMinimap
        v-if="canvas.isOpen.value && !isCovered"
        class="absolute right-4 bottom-20 z-50"
        :canvas="canvas.minimap"
      />
    </template>
  </MockupCanvas>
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

.dms-components-world
  :deep(:is([data-dms-design-frame], [data-dms-component-card-surface])) {
  --dms-zoom: initial;
  --dms-line: initial;
}

.dms-board-frame {
  outline: calc(var(--dms-line, 1px) * 2.5) solid var(--ui-primary);
  outline-offset: calc(var(--dms-line, 1px) * 6);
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
