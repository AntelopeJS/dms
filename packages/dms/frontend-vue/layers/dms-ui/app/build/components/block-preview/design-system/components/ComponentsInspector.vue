<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import type { ComponentsSelection } from "../../../../composables/block-preview/useComponentsCanvas";
import type { MockupPlace } from "../../../../composables/block-preview/useMockupGoTo";
import type { ProjectCompositions } from "../../../../composables/block-preview/useProjectCompositions";
import type { ReachTest } from "../../../../composables/block-preview/componentsReach";
import type { ComponentsDesign } from "../../../../composables/block-preview/useComponentsDesign";
import {
  cardUsages,
  CANVAS_LANES,
  type CanvasCards,
} from "../../../../utils/designComposition";
import { useCardTitle } from "../../../../composables/block-preview/useCardTitle";
import type { RegistryVariant } from "../../../../utils/designRegistry";
import {
  designRungs,
  reaches,
  rungUsages,
  tunerTarget,
  type TunerLevel,
} from "../../../../utils/designTuner";
import { atomKey, defaultFillOf } from "../../../../utils/designComponents";
import type {
  AgentRequest,
  AtomUsage,
  CompositionPlace,
} from "../../../../utils/mockupAtomUsage";
import type { DesignSystem } from "../../../../composables/block-preview/useDesignSystem";
import DesignComposer from "../DesignComposer.vue";
import DesignWriteStatus from "../DesignWriteStatus.vue";
import DesignTuner from "../tuner/DesignTuner.vue";
import MockupDrawerToggle from "../../MockupDrawerToggle.vue";
import ComponentPlaces from "./ComponentPlaces.vue";
import ComponentLinksList from "./ComponentLinksList.vue";
import ComponentsEmpty from "./ComponentsEmpty.vue";
import ComponentsSubject from "./ComponentsSubject.vue";
import CompositionInspector from "./CompositionInspector.vue";
import type { MockupUses } from "../../../../utils/projectCompositions";
import VariantTiles from "./VariantTiles.vue";

/**
 * The Components mode's inspector, where the Design system mode has its own.
 * An atom is tuned here: the variant clicked on the canvas heads it, and its
 * body scrolls through a live tile per variant to switch, then "Apply to",
 * and the Tuner's controls. A molecule or an organism says what it is made
 * of, each part a way to its card: it is tuned through its atoms, never on
 * its own. Both say which cards use them, where the mockup and the project's
 * code use what the current "Apply to" choice reaches, each place of the
 * mockup a way there, and end on a request to the agent about them. A named
 * composition of the project shows what it is, where it is used and its
 * own history.
 * The inspector is the editor's chrome but for the tiles' samples, which
 * draw the project's design and follow the Tuner.
 */
const props = defineProps<{
  /** The cards of the canvas, linked by what each is made of. */
  cards: CanvasCards;
  /** Where the design system stands, which the inspector's foot says. */
  design: Pick<
    DesignSystem,
    "status" | "problem" | "last" | "isEditable" | "snapshot" | "draftSettings"
  >;
  tuning: ComponentsDesign;
  selected: ComponentsSelection | undefined;
  usages: readonly AtomUsage[];
  /** How many elements the hovered "Apply to" choice would change are off the canvas. */
  offscreen: number;
  compositions: ProjectCompositions;
  placesOf: (name: string) => CompositionPlace[];
  elsewhereOf: (name: string) => MockupUses[];
}>();
const emit = defineEmits<{
  select: [next: ComponentsSelection | undefined];
  hover: [card?: string];
  /** What a hovered "Apply to" choice would change, or none once it is left. */
  preview: [test: ReachTest | undefined];
  /** Fit the canvas to everything the hovered choice would change. */
  fitReach: [];
  goTo: [place: MockupPlace];
  ask: [request: AgentRequest];
}>();
const { t, te } = useI18n();
const { processI18n } = useTranslation();
const titleOf = useCardTitle();
const K = "dms.mockup.design_system";

const card = computed(() =>
  props.selected ? props.cards.byId(props.selected.card) : undefined,
);
const isAtom = computed(() => card.value?.lane === "atom");
const composition = computed(() => {
  const name = props.selected?.composition;
  return name
    ? props.compositions.list.value.find((entry) => entry.name === name)
    : undefined;
});
const variant = computed(() => props.selected?.variant);
const variants = computed((): RegistryVariant[] => {
  const own = card.value?.family?.variants ?? [];
  const current = variant.value;
  const known = own.some(
    (entry) =>
      current &&
      entry.atom === current.atom &&
      entry.variant === current.variant,
  );
  return current && !known && isAtom.value ? [...own, current] : own;
});
const target = computed(() =>
  isAtom.value && variant.value
    ? tunerTarget(
        variant.value.atom,
        variant.value.variant,
        props.tuning.settings.value,
      )
    : undefined,
);
const rungs = computed(() =>
  target.value
    ? designRungs({
        target: target.value,
        usages: props.usages,
        settings: props.tuning.settings.value,
        t,
        te,
      })
    : [],
);
const rung = ref(0);
watch(
  () => variant.value && atomKey(variant.value.atom, variant.value.variant),
  () => (rung.value = 0),
);
const parts = computed(
  () =>
    card.value?.parts.flatMap((id) => {
      const part = props.cards.byId(id);
      return part ? [part] : [];
    }) ?? [],
);
const users = computed(() =>
  card.value ? props.cards.usersOf(card.value.id) : [],
);
const places = computed((): AtomUsage[] => {
  if (target.value) {
    return rungUsages({
      target: target.value,
      usages: props.usages,
      settings: props.tuning.settings.value,
      level: rungs.value[rung.value]?.id ?? "atom",
    });
  }
  return card.value ? cardUsages(card.value, props.usages) : [];
});
const subject = computed(() => {
  const label = rungs.value[rung.value]?.label;
  return label ?? (card.value ? titleOf(card.value) : "");
});
const lanes = computed(() =>
  CANVAS_LANES.filter((lane) => lane !== "project").map((lane) => ({
    lane,
    count: props.cards.list.filter((entry) => entry.lane === lane).length,
  })),
);

function element(): HTMLElement | undefined {
  const current = variant.value;
  if (!current) return undefined;
  const cell = document.querySelector(
    `[data-dms-workshop-sample="${atomKey(current.atom, current.variant)}:rest"]`,
  );
  const root = cell?.firstElementChild;
  return root instanceof HTMLElement ? root : undefined;
}

function pick(sample: RegistryVariant): void {
  if (!card.value) return;
  emit("select", {
    card: card.value.id,
    variant: sample,
    state: props.selected?.state ?? "rest",
  });
}

function preview(level: TunerLevel | undefined): void {
  const on = target.value;
  if (!level || !on) {
    emit("preview", undefined);
    return;
  }
  const defaultFill = defaultFillOf(on.atom, props.tuning.settings.value);
  emit("preview", (atom, name) =>
    reaches({ atom, variant: name }, { target: on, level, defaultFill }),
  );
}

const body = useTemplateRef<HTMLElement>("body");
watch(card, () => {
  emit("preview", undefined);
  if (body.value) body.value.scrollTop = 0;
});
</script>

<template>
  <div
    class="relative isolate flex min-h-0 flex-1 flex-col"
    data-dms-components-inspector
  >
    <ComponentsSubject
      v-if="card && isAtom && variant"
      :card="card"
      :variant="variant"
      @close="emit('select', undefined)"
    />
    <header
      v-else
      class="border-default flex items-center gap-2.5 border-b px-4 py-3"
    >
      <span
        class="bg-elevated text-toned flex size-8 shrink-0 items-center justify-center rounded-lg"
        aria-hidden="true"
      >
        <UIcon :name="card?.icon ?? 'i-ph-squares-four'" class="size-4" />
      </span>
      <div class="flex min-w-0 flex-1 flex-col">
        <h2
          class="text-highlighted truncate text-sm font-semibold"
          :class="{ 'font-mono': composition }"
          data-dms-components-inspector-title
        >
          {{
            composition?.name ??
            (card ? titleOf(card) : t(`${K}.mode_components`))
          }}
        </h2>
        <p class="text-muted truncate text-xs">
          <template v-if="composition">
            {{ t(`${K}.composition_level`) }} ·
            <span class="text-2xs font-mono">
              design/components/{{ composition.name }}.json
            </span>
          </template>
          <template v-else-if="card">
            {{ t(`${K}.level_${card.lane}`) }} ·
            <span class="text-2xs font-mono">{{ card.source }}</span>
          </template>
          <template v-else>{{ t(`${K}.canvas_label`) }}</template>
        </p>
      </div>
      <UButton
        v-if="card"
        size="sm"
        color="neutral"
        variant="ghost"
        icon="i-ph-x"
        :aria-label="t(`${K}.bubble_close`)"
        data-dms-components-inspector-close
        @click="emit('select', undefined)"
      />
      <MockupDrawerToggle :label="t(`${K}.components_inspector_close`)" />
    </header>
    <div ref="body" class="min-h-0 flex-1 overflow-y-auto">
      <VariantTiles
        v-if="card && isAtom && variant"
        :variant="variant"
        :variants="variants"
        :usages="usages"
        @pick="pick"
      />
      <div>
        <ComponentsEmpty v-if="!card" class="px-4 py-4" :lanes="lanes" />
        <CompositionInspector
          v-else-if="composition"
          :composition="composition"
          :places="placesOf(composition.name)"
          :elsewhere="elsewhereOf(composition.name)"
          @go-to="emit('goTo', $event)"
          @changed="compositions.read()"
        />
        <DesignTuner
          v-else-if="isAtom && target"
          v-model:rung="rung"
          :tuning="tuning"
          :target="target"
          :rungs="rungs"
          :element="element"
          :offscreen="offscreen"
          data-dms-components-tuner
          @fit-reach="emit('fitReach')"
          @preview="preview"
        />
        <template v-else>
          <div
            v-if="card.description || card.module"
            class="flex flex-col gap-2 px-4 pt-4"
            data-dms-components-inspector-about
          >
            <p v-if="card.description" class="text-toned text-sm">
              {{ processI18n(card.description) }}
            </p>
            <div v-if="card.module" class="flex flex-wrap items-center gap-1.5">
              <UBadge
                color="neutral"
                variant="soft"
                size="sm"
                icon="i-ph-puzzle-piece"
                :label="processI18n(card.module.title)"
                data-dms-components-inspector-module
              />
              <UBadge
                v-if="card.isUntagged"
                color="warning"
                variant="soft"
                size="sm"
                :label="t(`${K}.untagged`)"
              />
            </div>
            <p v-if="card.isUntagged" class="text-muted text-xs">
              {{ t(`${K}.untagged_hint`) }}
            </p>
          </div>
          <ComponentLinksList
            v-if="parts.length"
            class="px-4 pt-4"
            :title="t(`${K}.made_of`)"
            :cards="parts"
            :catalog="tuning.catalog"
            @go="emit('select', { card: $event })"
            @hover="emit('hover', $event)"
          />
          <p
            v-if="card.lane !== 'project'"
            class="bg-elevated/60 text-muted mx-4 mt-3 rounded-lg px-3 py-2 text-xs leading-relaxed"
            data-dms-components-through-atoms
          >
            {{ t(`${K}.through_atoms`) }}
          </p>
        </template>
        <div
          v-if="card && !composition"
          class="border-default flex flex-col gap-4 border-t px-4 py-4"
        >
          <ComponentPlaces
            v-if="card.lane !== 'project'"
            :usages="places"
            @go-to="emit('goTo', $event)"
          />
          <ComponentLinksList
            v-if="users.length"
            :title="t(`${K}.used_by`)"
            :cards="users"
            :catalog="tuning.catalog"
            @go="emit('select', { card: $event })"
            @hover="emit('hover', $event)"
          />
        </div>
      </div>
    </div>
    <div
      v-if="card && card.lane !== 'project'"
      class="border-default border-t p-3"
    >
      <DesignComposer
        :subject="subject"
        :icon="card.icon"
        @send="emit('ask', { subject, text: $event, places })"
      />
    </div>
    <footer class="border-default flex items-center border-t px-4 py-2.5">
      <DesignWriteStatus :design="design" />
    </footer>
  </div>
</template>
