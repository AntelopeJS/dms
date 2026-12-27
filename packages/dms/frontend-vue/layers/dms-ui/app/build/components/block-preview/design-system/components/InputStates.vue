<script setup lang="ts">
import { computed } from "vue";
import { FORCED_STATE_ATTRIBUTE } from "../../../../composables/block-preview/useForcedStates";
import { injectDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import {
  INPUT_ROWS,
  type RegistryVariant,
  type SampleState,
} from "../../../../utils/designRegistry";
import DesignInputSample from "./DesignInputSample.vue";
import DesignSurfaceAtoms from "./DesignSurfaceAtoms.vue";

/**
 * The inspector's states of the input selected on the canvas: the same
 * control drawn at rest and in each state it has, one under the other, each
 * on the project's surface and under its atom settings so the Tuner's shapes reach it as they reach the
 * canvas. Hover and focus are forced on their sample, the rest are the
 * control's own props and its field's error. An atom that is no input has none.
 */
const props = defineProps<{ variant: RegistryVariant }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const surface = injectDesignSurface();

const row = computed(() =>
  props.variant.atom === "input"
    ? INPUT_ROWS.get(props.variant.variant)
    : undefined,
);
const states = computed((): SampleState[] => [
  "rest",
  ...(row.value?.states ?? []),
]);
const forced = (state: SampleState): Record<string, string> =>
  state === "hover" || state === "focus"
    ? { [FORCED_STATE_ATTRIBUTE]: state }
    : {};
</script>

<template>
  <section
    v-if="row"
    class="border-default border-b-thin flex flex-col gap-3 px-4 pt-3 pb-4"
    data-dms-components-input-states
  >
    <h3 class="text-muted text-xs">{{ t(`${K}.input_states`) }}</h3>
    <div
      v-for="state in states"
      :key="state"
      class="flex flex-col gap-1"
      :data-dms-components-input-state="state"
    >
      <span class="text-toned text-xs">
        {{ t(`${K}.tuner.state_${state}`) }}
      </span>
      <div
        class="bg-default ring-default rounded-lg p-2.5 ring"
        :class="surface.binding.value.class"
        :style="surface.binding.value.style"
        data-dms-design-surface
        v-bind="forced(state)"
      >
        <DesignSurfaceAtoms>
          <DesignInputSample
            :key="variant.variant"
            :variant="variant.variant"
            :state="state"
          />
        </DesignSurfaceAtoms>
      </div>
    </div>
  </section>
</template>
