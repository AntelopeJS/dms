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
import DesignSurfaceAtoms from "./DesignSurfaceAtoms.vue";
import ComponentCardTabs from "./ComponentCardTabs.vue";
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
 * while the card is hovered, focused or selected. A click on a sample picks
 * its variant and state, a click on a tab of a block card that has several
 * picks that tab, anywhere else the card. The only ring is the card's
 * own, for its selection or the pointer, an outline of its surface that
 * follows the surface's corner at a fixed distance, whatever the project's
 * radius; no card fades or is outlined for the chain of another. What a
 * hovered "Apply to" choice reaches is tinted inside, and the card's name
 * takes the accent. Its name tile replaces the label above it
 * while the canvas is zoomed out past the tile zoom.
 */
const props = defineProps<{
  card: ComponentCard;
  /** How many pages of the mockup render it. */
  pages: number;
  /** The `atom:variant` the inspector tunes, when this card is selected. */
  variant: string | undefined;
  /** The id of the tab a block card shows; the first while none is picked. */
  tab?: string;
  /** The cell the keyboard is on, `atom:variant:state`, when this card is selected. */
  focusedCell: string | undefined;
  isSelected: boolean;
  /** What a hovered "Apply to" choice would change in it, none when nothing. */
  reach: CardReach | undefined;
}>();
const emit = defineEmits<{
  select: [
    pick?:
      { variant: RegistryVariant; state: SampleState } | { sample: string },
  ];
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
  hasPreview.value && props.card.lane === "organism"
    ? "w-160"
    : WIDTH[props.card.kind],
);
const surface = injectDesignSurface();
const titleOf = useCardTitle();
const title = computed(() => titleOf(props.card));
/** A block's card and a module component's draw a preview on a sample. */
const hasPreview = computed(
  () => props.card.kind === "block" || props.card.kind === "module",
);
const isAtom = computed(
  () => props.card.lane === "atom" && !!props.card.family,
);
</script>

<template>
  <article
    class="dms-component-card relative rounded-2xl"
    :class="width"
    :data-dms-component-card="card.id"
    :data-selected="isSelected || undefined"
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
    <div class="contents" data-dms-component-card-surface>
      <div
        class="dms-component-card-body bg-default text-default ring-default relative isolate overflow-hidden rounded-2xl shadow-sm ring-1 transition-colors duration-300"
        :class="[isAtom ? 'p-3' : 'p-5', surface.binding.value.class]"
        data-dms-component-card-body
        data-dms-design-surface
      >
        <DesignSurfaceAtoms>
          <AtomVariants
            v-if="isAtom && card.family"
            :family="card.family"
            :selected="isSelected ? variant : undefined"
            :focused="focusedCell"
            :is-reached="!!reach"
            @pick="
              (sample, state) => emit('select', { variant: sample, state })
            "
          />
          <ProjectCardBody v-else-if="card.lane === 'project'" :id="card.id" />
          <template v-else-if="hasPreview">
            <ComponentCardTabs
              :card="card"
              :tab="tab"
              @pick="(sample) => emit('select', { sample })"
            />
            <ComponentCardPreview :card="card" :tab="tab" />
          </template>
          <ComponentCardAbout v-else :card="card" />
        </DesignSurfaceAtoms>
        <CanvasNameTile :name="title" />
        <ReachTint v-if="reach" :reach="reach" />
      </div>
    </div>
    <span
      class="dms-component-card-frame pointer-events-none absolute inset-0 rounded-2xl"
      :class="surface.binding.value.class"
      aria-hidden="true"
      data-dms-component-card-frame
    />
  </article>
</template>

<style scoped>
.dms-component-card-label {
  width: calc(100% * var(--dms-zoom, 1));
  transform: scale(calc(1 / var(--dms-zoom, 1)));
}

.dms-component-card-frame {
  outline: calc(var(--dms-line, 1px) * 2) solid transparent;
  outline-offset: calc(var(--dms-line, 1px) * 6);
}

.dms-component-card:hover .dms-component-card-frame {
  outline-color: var(--ui-border-accented);
}

.dms-component-card[data-selected] .dms-component-card-frame {
  outline-width: calc(var(--dms-line, 1px) * 2.5);
  outline-color: var(--ui-primary);
}

.dms-component-card:hover [data-dms-component-card-pages] {
  opacity: 1;
}
</style>
