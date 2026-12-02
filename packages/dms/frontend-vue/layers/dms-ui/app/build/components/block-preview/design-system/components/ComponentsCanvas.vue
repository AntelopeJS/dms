<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import {
  computed,
  nextTick,
  onMounted,
  toRef,
  useTemplateRef,
  watch,
} from "vue";
import { useCanvasGestures } from "../../../../composables/block-preview/useCanvasGestures";
import type { ReachTest } from "../../../../composables/block-preview/componentsReach";
import type { ComponentsCanvas } from "../../../../composables/block-preview/useComponentsCanvas";
import { useComponentsFocus } from "../../../../composables/block-preview/useComponentsFocus";
import { injectDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import {
  COMPONENT_CARDS,
  type ComponentCard as Card,
  type CompositionChain,
} from "../../../../utils/designComposition";
import type {
  RegistryVariant,
  SampleState,
} from "../../../../utils/designRegistry";
import { atomKey } from "../../../../utils/designComponents";
import ComponentCard from "./ComponentCard.vue";
import CompositionLinks from "./CompositionLinks.vue";

/**
 * The Components mode's canvas, the Overview's camera and gestures: a lane
 * per level, atoms, molecules, organisms, then the project's own, each card
 * at its natural size. A click selects what it lands on and the camera fits
 * it: a card, or the row of the variant whose sample was clicked. The arrows
 * walk the cells of an atom card, then the cards; Enter goes into a card,
 * Escape climbs back to it, then to the whole canvas. While a choice of
 * "Apply to" is hovered, each card tints what it would change, in place of
 * the links of the chain, and how much of it is off screen is reported, for
 * the inspector to offer a fit.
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
}>();
const hovered = defineModel<string | undefined>("hovered");
/** How many elements a hovered "Apply to" choice would change are off screen. */
const offscreen = defineModel<number>("offscreen", { default: 0 });
const { t } = useI18n();
const K = "dms.mockup.design_system";
const surface = injectDesignSurface();

/** The space between two columns, which holds the links. */
const COLUMN_GAP = 200;
const COLUMN_WIDTH = [40 * 16, 27 * 16, 40 * 16];
/** The columns of lanes: atoms, molecules, then organisms with the project's own under them, which keeps the canvas closer to a screen's shape. */
const COLUMNS: readonly (readonly Card["lane"][])[] = [
  ["atom"],
  ["molecule"],
  ["organism", "project"],
];
const columns = computed(() =>
  COLUMNS.map((laneIds, index) => ({
    left: COLUMN_WIDTH.slice(0, index).reduce(
      (sum, width) => sum + width + COLUMN_GAP,
      0,
    ),
    lanes: laneIds.map((lane) => ({
      lane,
      cards: COMPONENT_CARDS.filter((card) => card.lane === lane),
    })),
  })),
);

const viewport = useTemplateRef<HTMLElement>("viewport");
const world = useTemplateRef<HTMLElement>("world");
const focus = useComponentsFocus({
  canvas: props.canvas,
  world,
  reach: toRef(props, "reach"),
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
defineExpose({ fitReach: focus.fitReach });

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
  viewport.value?.focus({ preventScroll: true });
  if (startPan(event)) return;
  if (event.target === viewport.value || event.target === world.value) {
    props.canvas.select(undefined);
  }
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
    class="bg-muted relative min-h-0 touch-none overflow-clip outline-none select-none"
    :aria-label="t(`${K}.canvas_label`)"
    data-dms-components-viewport
    data-dms-design-components
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="stopPanning"
    @pointercancel="stopPanning"
    @keydown="onKey"
  >
    <div
      ref="world"
      class="dms-components-world absolute top-0 left-0 origin-top-left"
      :class="surface.binding.value.class"
      :style="surface.binding.value.style"
      data-dms-components-world
    >
      <CompositionLinks
        :frames="canvas.frames.value"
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
          class="relative flex flex-col gap-32"
          :data-dms-components-lane="entry.lane"
        >
          <ComponentCard
            v-for="card in entry.cards"
            :key="card.id"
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
          <h2
            class="dms-components-lane-title text-highlighted absolute bottom-full left-0 flex origin-bottom-left items-baseline gap-2 text-sm font-semibold"
            data-dms-chrome
            :data-dms-components-lane-title="entry.lane"
          >
            {{ t(`${K}.lane_${entry.lane}`) }}
            <span class="text-dimmed text-xs font-normal">
              {{ entry.cards.length }}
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
.dms-components-world {
  --dms-line: calc(1px / var(--dms-zoom, 1));
}

.dms-components-column {
  gap: 20rem;
}

.dms-components-lane-title {
  transform: translateY(calc(-34px / var(--dms-zoom, 1)))
    scale(calc(1 / var(--dms-zoom, 1)));
  white-space: nowrap;
}
</style>
