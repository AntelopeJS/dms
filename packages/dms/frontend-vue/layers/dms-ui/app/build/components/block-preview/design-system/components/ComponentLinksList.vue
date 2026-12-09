<script setup lang="ts">
import { computed } from "vue";
import type { ComponentCard } from "../../../../utils/designComposition";
import { useCardTitle } from "../../../../composables/block-preview/useCardTitle";
import type {
  AtomCatalogEntry,
  AtomName,
  AtomReach,
} from "../../../../utils/designComponents";

const props = defineProps<{
  /**
   * A list of cards in the inspector, "Made of" or "Used by": each row names a
   * card and its level, an atom says how far its settings reach, and a click
   * goes to that card on the canvas. Hovering a row lights it on the canvas.
   */
  title: string;
  cards: readonly ComponentCard[];
  /** What each atom offers to tune, for how far its settings reach. */
  catalog: (atom: AtomName) => AtomCatalogEntry;
}>();
const emit = defineEmits<{ go: [card: string]; hover: [card?: string] }>();
const { t } = useI18n();
const titleOf = useCardTitle();
const K = "dms.mockup.design_system";

const REACH_ICON: Record<AtomReach, string> = {
  ui: "i-ph-sliders-horizontal",
  none: "i-ph-plug",
};

const rows = computed(() =>
  props.cards.map((card) => {
    const atom = card.family?.variants[0]?.atom;
    const reach: AtomReach | undefined =
      card.lane === "atom" && atom ? props.catalog(atom).via : undefined;
    return { card, reach };
  }),
);
</script>

<template>
  <section class="flex flex-col gap-1.5" data-dms-component-links-list>
    <h3 class="text-muted text-xs font-medium">{{ title }}</h3>
    <div class="-mx-2 flex flex-col">
      <DmsRowButton
        v-for="{ card, reach } in rows"
        :key="card.id"
        class="focus-visible:bg-elevated group/link w-auto gap-2.5 rounded-lg px-2 py-1.5"
        :data-dms-component-link-to="card.id"
        @click="emit('go', card.id)"
        @pointerenter="emit('hover', card.id)"
        @pointerleave="emit('hover')"
        @focus="emit('hover', card.id)"
        @blur="emit('hover')"
      >
        <span
          class="bg-elevated text-toned flex size-7 shrink-0 items-center justify-center rounded-lg"
          aria-hidden="true"
        >
          <UIcon :name="card.icon" class="size-4" />
        </span>
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-highlighted truncate text-xs font-medium">
            {{ titleOf(card) }}
          </span>
          <span class="text-muted text-2xs truncate">
            {{ t(`${K}.level_${card.lane}`) }}
            <template v-if="reach">
              · {{ t(`${K}.tuner.reach_${reach}`) }}
            </template>
          </span>
        </span>
        <UIcon
          v-if="reach"
          :name="REACH_ICON[reach]"
          class="size-3.5 shrink-0"
          :class="reach === 'none' ? 'text-warning' : 'text-dimmed'"
        />
        <UIcon
          name="i-ph-arrow-right"
          class="text-dimmed group-hover/link:text-highlighted size-3.5 shrink-0"
        />
      </DmsRowButton>
    </div>
  </section>
</template>
