<script setup lang="ts">
import { computed } from "vue";
import {
  type ComponentsDesign,
  useTunerWriter,
} from "../../../../composables/block-preview/useComponentsDesign";
import { choiceSettings } from "../../../../utils/designComponents";
import { TUNER_METRIC_KEYS } from "../../../../utils/tunerMeasure";
import {
  scopeOf,
  type TunerLevel,
  type TunerRung,
  type TunerTarget,
} from "../../../../utils/designTuner";
import TunerChoices from "./TunerChoices.vue";
import TunerDefaults from "./TunerDefaults.vue";
import TunerReach from "./TunerReach.vue";
import TunerSizing from "./TunerSizing.vue";

/**
 * The Tuner in the component inspector: how far a change reaches
 * ("Apply to"), then the controls the atom reads. Each control writes
 * `design/` once it rests, and every instance follows. An atom the design
 * system does not tune yet says so.
 */
const props = withDefaults(
  defineProps<{
    tuning: ComponentsDesign;
    target: TunerTarget;
    rungs?: readonly TunerRung[];
    /** The instance the Tuner reads its readouts on. */
    element?: () => HTMLElement | undefined;
    /** How many elements the hovered "Apply to" choice would change are off the canvas. */
    offscreen?: number;
  }>(),
  {
    rungs: () => [],
    element: () => () => undefined,
    offscreen: 0,
  },
);
const rung = defineModel<number>("rung", { default: 0 });
const emit = defineEmits<{
  /** The reach a hovered "Apply to" choice would have, or none once the pointer leaves. */
  preview: [level: TunerLevel | undefined];
  /** Fit the canvas to everything the hovered choice would change. */
  fitReach: [];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const writer = useTunerWriter(props.tuning);

const level = computed(
  (): TunerLevel | undefined => props.rungs[rung.value]?.id,
);
const via = computed(() => props.tuning.catalog(props.target.atom).via);
const hasSteps = computed(() => {
  const { settings } = props.tuning.catalog(props.target.atom);
  return TUNER_METRIC_KEYS.some((key) => Object.hasOwn(settings, key));
});
const hasChoices = computed(
  () => choiceSettings(props.tuning.catalog(props.target.atom)).length > 0,
);
const scope = computed(() =>
  level.value ? scopeOf(props.target, level.value) : "*",
);
const roleColour = computed(() =>
  props.target.role ? props.tuning.swatch(props.target.role) : undefined,
);

function reachTo(next: TunerLevel): void {
  const index = props.rungs.findIndex((entry) => entry.id === next);
  if (index >= 0) rung.value = index;
}
</script>

<template>
  <section
    class="flex flex-col text-sm"
    role="group"
    :aria-label="t(`${K}.tuner.title`)"
    data-dms-tuner
  >
    <TunerReach
      v-model="rung"
      class="px-4 pt-4 pb-3"
      :rungs="rungs"
      :role-colour="roleColour"
      :offscreen="offscreen"
      @fit="emit('fitReach')"
      @preview="
        emit('preview', $event === undefined ? undefined : rungs[$event]?.id)
      "
    />
    <div class="border-default border-t-thin flex flex-col gap-3 px-4 py-3">
      <template v-if="via === 'ui'">
        <TunerSizing
          v-if="hasSteps"
          :key="scope"
          :tuning="tuning"
          :target="target"
          :scope="scope"
          :element="element"
          :writer="writer"
          :level="level"
          :rungs="rungs"
          @reach="reachTo"
        />
        <TunerChoices
          v-if="hasChoices"
          :tuning="tuning"
          :target="target"
          :writer="writer"
        />
        <TunerDefaults :tuning="tuning" :target="target" :writer="writer" />
      </template>
      <div
        v-else
        class="bg-warning/10 text-warning rounded-lg px-2.5 py-2 text-xs"
        data-dms-tuner-honest
      >
        <p class="font-medium">{{ t(`${K}.tuner.none_title`) }}</p>
        <p class="mt-0.5 opacity-90">{{ t(`${K}.tuner.none_hint`) }}</p>
      </div>
    </div>
  </section>
</template>
