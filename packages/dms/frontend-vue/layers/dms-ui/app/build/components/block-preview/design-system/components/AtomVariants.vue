<script setup lang="ts">
import {
  atomKey,
  type AtomName,
  variantLabel,
} from "../../../../utils/designComponents";
import { computed } from "vue";
import { FORCED_STATE_ATTRIBUTE } from "../../../../composables/block-preview/useForcedStates";
import type {
  RegistryFamily,
  RegistryGroup,
  RegistryVariant,
  SampleState,
} from "../../../../utils/designRegistry";
import DesignAtomSample from "./DesignAtomSample.vue";

/**
 * An atom card's body: each variant drawn by the real atom in the project's
 * theme, side by side in the states it has. The variant the inspector tunes
 * is the selection, marked on its whole row, since a change reaches every
 * state, or, for an atom drawn in one state, by an outline of the sample
 * that follows its corner at a fixed distance, whatever the radius tuned. While the keyboard walks the states, the column it is on has
 * its header in the editor's colour and a soft ground under its cell, never
 * a second ring. While a hovered "Apply to" choice reaches the card, its
 * tint shows through the selected row, which keeps its ring, drawn darker so
 * it still reads on the tint, and the keyboard's cell drops its ground, so
 * the tint is never laid twice. A click on a sample selects that variant in
 * that state, and a click anywhere else on its row, the label included,
 * selects it at rest; the whole row is highlighted under the pointer. The
 * keyboard reaches a row through the canvas's walk of the cells.
 */
const props = defineProps<{
  family: RegistryFamily;
  /** The `atom:variant` the inspector tunes. */
  selected: string | undefined;
  /** The cell the keyboard is on, `atom:variant:state`, none after a click. */
  focused: string | undefined;
  /** A hovered "Apply to" choice reaches something in the card. */
  isReached?: boolean;
}>();
const emit = defineEmits<{
  pick: [sample: RegistryVariant, state: SampleState];
}>();
const { t, te } = useI18n();
const K = "dms.mockup.design_system";

const hasStates = computed(() => props.family.states.length > 1);
const isSpanning = (sample: RegistryVariant): boolean =>
  !!props.family.spanning?.includes(atomKey(sample.atom, sample.variant));
const statesOf = (sample: RegistryVariant): SampleState[] =>
  isSpanning(sample) ? ["rest"] : props.family.states;
const isSelected = (sample: RegistryVariant): boolean =>
  props.selected === atomKey(sample.atom, sample.variant);
const label = (sample: RegistryVariant): string =>
  variantLabel(sample.atom, sample.variant, t, te);
const FILLS_CELL: ReadonlySet<AtomName> = new Set([
  "input",
  "card",
  "sidebar",
  "nav",
  "iconWell",
  "surface",
  "chart",
  "kpi",
  "table",
  "tabs",
]);
const groups = computed(
  (): RegistryGroup[] =>
    props.family.groups ?? [{ id: "", variants: props.family.variants }],
);
const fillsCells = computed(() =>
  props.family.variants.some((sample) => FILLS_CELL.has(sample.atom)),
);
const cellClass = (sample: RegistryVariant) => ({
  "w-fit max-w-full": !FILLS_CELL.has(sample.atom),
  "col-start-2 col-end-[-1]": isSpanning(sample),
});
const rowClass = (sample: RegistryVariant) => {
  if (!isSelected(sample)) return "";
  return props.isReached
    ? "ring ring-(--ui-text-muted) ring-inset"
    : "bg-elevated/70 ring-accented ring ring-inset";
};
const cellKey = (sample: RegistryVariant, state: SampleState): string =>
  `${atomKey(sample.atom, sample.variant)}:${state}`;
const focusedState = computed(() => {
  const state = props.focused?.split(":")[2];
  return props.family.states.find((entry) => entry === state);
});
const forced = (state: SampleState): Record<string, string> =>
  state === "hover" || state === "focus"
    ? { [FORCED_STATE_ATTRIBUTE]: state }
    : {};
</script>

<template>
  <div
    v-if="hasStates"
    class="grid grid-cols-[minmax(0,6.5rem)_repeat(var(--states),minmax(0,1fr))] gap-x-2"
    :style="{ '--states': family.states.length }"
  >
    <div class="col-span-full grid grid-cols-subgrid px-2 pb-1">
      <span />
      <span
        v-for="state in family.states"
        :key="state"
        class="text-xs transition-colors duration-150"
        :class="
          state === focusedState ? 'text-primary font-semibold' : 'text-muted'
        "
        :data-focused="state === focusedState || undefined"
        data-dms-workshop-state
      >
        {{ t(`${K}.tuner.state_${state}`) }}
      </span>
    </div>
    <div
      v-for="sample in family.variants"
      :key="atomKey(sample.atom, sample.variant)"
      class="hover:bg-elevated/50 col-span-full grid cursor-pointer grid-cols-subgrid items-center rounded-xl px-2 py-1.5 transition-colors duration-200"
      :class="rowClass(sample)"
      :data-dms-workshop-row="atomKey(sample.atom, sample.variant)"
      :aria-current="isSelected(sample) || undefined"
      @click.stop="emit('pick', sample, 'rest')"
    >
      <span
        class="text-toned block min-w-0 truncate text-xs first-letter:uppercase"
        data-dms-workshop-label
      >
        {{ label(sample) }}
      </span>
      <div
        v-for="state in statesOf(sample)"
        :key="state"
        class="relative isolate flex min-w-0 cursor-pointer items-center rounded-lg"
        :class="cellClass(sample)"
        v-bind="forced(state)"
        :data-dms-workshop-sample="cellKey(sample, state)"
        @click.stop="emit('pick', sample, state)"
      >
        <DesignAtomSample :sample="sample" :state="state" />
        <span
          v-if="focused === cellKey(sample, state) && !isReached"
          class="dms-cell-focus pointer-events-none absolute -z-10"
          data-dms-canvas-mark="focus"
          :data-dms-canvas-mark-for="cellKey(sample, state)"
        />
      </div>
    </div>
  </div>
  <div v-else class="flex flex-col gap-3">
    <section
      v-for="group in groups"
      :key="group.id"
      class="flex flex-col gap-1"
      :data-dms-workshop-group="group.id || undefined"
    >
      <h4
        v-if="family.groups"
        class="text-muted px-2.5 pt-1 text-xs font-medium"
        data-dms-workshop-group-title
      >
        {{ t(`${K}.group_${family.id}_${group.id}`) }}
      </h4>
      <div
        class="grid gap-1"
        :class="
          fillsCells
            ? 'grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]'
            : 'grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]'
        "
      >
        <figure
          v-for="sample in group.variants"
          :key="atomKey(sample.atom, sample.variant)"
          class="dms-variant-figure hover:bg-elevated/50 flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl p-2.5 transition-colors duration-200"
          :class="[
            { 'bg-elevated/70': isSelected(sample) && !isReached },
            group.variants.length === 1 || isSpanning(sample)
              ? 'col-span-full'
              : '',
          ]"
          :data-reached="isReached || undefined"
          :data-dms-design-variant="atomKey(sample.atom, sample.variant)"
          :aria-current="isSelected(sample) || undefined"
          @click.stop="emit('pick', sample, 'rest')"
        >
          <div
            class="flex min-w-0 items-center rounded-lg"
            :class="cellClass(sample)"
            :data-dms-workshop-sample="cellKey(sample, 'rest')"
          >
            <DesignAtomSample :sample="sample" />
          </div>
          <figcaption
            class="text-toned min-w-0 truncate text-xs first-letter:uppercase"
            :class="{ 'sr-only': family.groups }"
            data-dms-workshop-label
          >
            {{ label(sample) }}
          </figcaption>
        </figure>
      </div>
    </section>
  </div>
</template>

<style scoped>
.dms-variant-figure[aria-current] :deep([data-dms-workshop-sample] > *) {
  outline: calc(var(--dms-line, 1px) * 1.5) solid var(--ui-border-accented);
  outline-offset: calc(var(--dms-line, 1px) * 4);
}

.dms-variant-figure[aria-current][data-reached]
  :deep([data-dms-workshop-sample] > *) {
  outline-color: var(--ui-text-muted);
}

.dms-cell-focus {
  inset: calc(var(--dms-line, 1px) * -4);
  border-radius: calc(var(--dms-line, 1px) * 10);
  background: color-mix(in oklab, var(--ui-primary) 14%, transparent);
}
</style>
