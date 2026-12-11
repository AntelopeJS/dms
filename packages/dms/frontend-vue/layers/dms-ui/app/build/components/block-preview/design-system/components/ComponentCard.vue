<script setup lang="ts">
import { computed } from "vue";
import type { CardReach } from "../../../../utils/canvasReach";
import type { ComponentCard } from "../../../../utils/designComposition";
import type {
  RegistryVariant,
  SampleState,
} from "../../../../utils/designRegistry";
import AtomVariants from "./AtomVariants.vue";
import ComponentCardAbout from "./ComponentCardAbout.vue";
import ComponentCardPreview from "./ComponentCardPreview.vue";
import { useCardTitle } from "../../../../composables/block-preview/useCardTitle";
import { injectDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import ProjectCardBody from "./ProjectCardBody.vue";
import CanvasNameTile from "./CanvasNameTile.vue";
import ReachTint from "./ReachTint.vue";

/**
 * One card of the Components canvas: its name above it, drawn at its own
 * size on the screen however far the canvas is zoomed out, as the Overview
 * draws a page's title, and its components on a surface in the project's
 * design, light or dark with the canvas: the card's box binds the canvas's
 * scheme, its label above it stays in the user's own. The page count shows
 * while the card is hovered, focused or selected. A click on a sample picks its variant and
 * state, anywhere else the card. The only ring is the card's own, for its
 * selection, its chain or the pointer, an outline of its surface that
 * follows the surface's corner at a fixed distance, whatever the project's
 * radius; what a hovered "Apply to" choice reaches is tinted inside, and the
 * card's name takes the accent. Its name tile replaces the label above it
 * while the canvas is zoomed out past the tile zoom.
 */
const props = defineProps<{
  card: ComponentCard;
  /** How many pages of the mockup render it. */
  pages: number;
  /** The `atom:variant` the inspector tunes, when this card is selected. */
  variant: string | undefined;
  /** The cell the keyboard is on, `atom:variant:state`, when this card is selected. */
  focusedCell: string | undefined;
  isSelected: boolean;
  /** What a hovered "Apply to" choice would change in it, none when nothing. */
  reach: CardReach | undefined;
  /** In the chain of the card in focus: its parts or its users. */
  isLinked: boolean;
  /** Another card is in focus, and this one is not in its chain. */
  isDimmed: boolean;
}>();
const emit = defineEmits<{
  select: [pick?: { variant: RegistryVariant; state: SampleState }];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const WIDTH: Record<ComponentCard["kind"], string> = {
  atom: "w-160",
  block: "w-108",
  module: "w-108",
  project: "w-96",
};
/** An organism's preview draws a section of a page: its card is as wide as an atom's. */
const width = computed(() =>
  props.card.kind === "block" && props.card.lane === "organism"
    ? "w-160"
    : WIDTH[props.card.kind],
);
const surface = injectDesignSurface();
const titleOf = useCardTitle();
const title = computed(() => titleOf(props.card));
const isAtom = computed(
  () => props.card.lane === "atom" && !!props.card.family,
);
</script>

<template>
  <article
    class="dms-component-card relative rounded-2xl transition-opacity duration-200"
    :class="[width, { 'opacity-40': isDimmed }]"
    :data-dms-component-card="card.id"
    :data-selected="isSelected || undefined"
    :data-linked="isLinked || undefined"
    :data-reached="reach ? true : undefined"
    :aria-label="title"
    :aria-current="isSelected || undefined"
    @click.stop="emit('select')"
  >
    <div
      class="dms-component-card-label absolute bottom-full left-0 origin-bottom-left"
      data-dms-canvas-label
    >
      <div class="flex items-center gap-1.5 pb-2 text-xs">
        <UIcon :name="card.icon" class="text-muted size-3.5 shrink-0" />
        <span
          class="max-w-full shrink-0 truncate font-medium transition-colors duration-150"
          :class="reach ? 'text-primary' : 'text-highlighted'"
          data-dms-component-card-title
        >
          {{ title }}
        </span>
        <span class="text-dimmed text-2xs min-w-0 truncate font-mono">
          {{ card.source }}
        </span>
        <span
          v-if="pages"
          class="text-muted ms-auto shrink-0 opacity-0 transition-opacity duration-200"
          :class="{ 'opacity-100': isSelected }"
          data-dms-component-card-pages
        >
          {{ t(`${K}.tuner.used_pages`, { count: pages }, pages) }}
        </span>
      </div>
    </div>
    <div
      class="dms-component-card-body bg-default text-default ring-default relative isolate overflow-hidden rounded-2xl shadow-sm ring-1 transition-colors duration-300"
      :class="[isAtom ? 'p-3' : 'p-5', surface.binding.value.class]"
      :style="surface.binding.value.style"
      data-dms-component-card-body
      data-dms-design-surface
    >
      <AtomVariants
        v-if="isAtom && card.family"
        :family="card.family"
        :selected="isSelected ? variant : undefined"
        :focused="focusedCell"
        :is-reached="!!reach"
        @pick="(sample, state) => emit('select', { variant: sample, state })"
      />
      <ProjectCardBody v-else-if="card.lane === 'project'" :id="card.id" />
      <ComponentCardPreview v-else-if="card.kind === 'block'" :card="card" />
      <ComponentCardAbout v-else :card="card" />
      <CanvasNameTile :name="title" />
      <ReachTint v-if="reach" :reach="reach" />
    </div>
  </article>
</template>

<style scoped>
.dms-component-card-label {
  width: calc(100% * var(--dms-zoom, 1));
  transform: scale(calc(1 / var(--dms-zoom, 1)));
}

.dms-component-card-body {
  outline: calc(var(--dms-line, 1px) * 2) solid transparent;
  outline-offset: calc(var(--dms-line, 1px) * 6);
}

.dms-component-card:hover .dms-component-card-body {
  outline-color: var(--ui-border-accented);
}

.dms-component-card[data-linked] .dms-component-card-body {
  outline-color: color-mix(in oklab, var(--ui-primary) 45%, transparent);
}

.dms-component-card[data-selected] .dms-component-card-body {
  outline-width: calc(var(--dms-line, 1px) * 2.5);
  outline-color: var(--ui-primary);
}

.dms-component-card:hover [data-dms-component-card-pages] {
  opacity: 1;
}
</style>
