<script setup lang="ts">
import { computed } from "vue";
import { moveRadio, radioTabindex } from "../../utils/radioKeys";

const props = defineProps<{
  /** The sketch's named states, in its order. */
  names: readonly string[];
}>();
/** The state the sketch is drawn in: its own `html` when undefined, else a named state. The pick lives in the viewer, never in the spec. */
const state = defineModel<string | undefined>({ required: true });

const { t } = useI18n();
const picked = computed(() =>
  state.value === undefined ? 0 : props.names.indexOf(state.value) + 1,
);
</script>

<template>
  <div class="space-y-1.5" data-dms-mockup-sketch-states>
    <p class="text-muted text-xs font-medium">
      {{ t("dms.mockup.sketch_state") }}
    </p>
    <div
      class="border-default border-thin flex flex-wrap gap-0.5 rounded-md p-0.5"
      role="radiogroup"
      :aria-label="t('dms.mockup.sketch_state')"
      @keydown="moveRadio"
    >
      <UButton
        size="xs"
        color="neutral"
        role="radio"
        :variant="state === undefined ? 'soft' : 'ghost'"
        :aria-checked="state === undefined"
        :tabindex="radioTabindex(0, picked)"
        data-dms-mockup-sketch-state=""
        @click="state = undefined"
      >
        {{ t("dms.mockup.sketch_state_default") }}
      </UButton>
      <UButton
        v-for="(name, index) in names"
        :key="name"
        size="xs"
        color="neutral"
        role="radio"
        :variant="state === name ? 'soft' : 'ghost'"
        :aria-checked="state === name"
        :tabindex="radioTabindex(index + 1, picked)"
        :data-dms-mockup-sketch-state="name"
        @click="state = name"
      >
        {{ name }}
      </UButton>
    </div>
  </div>
</template>
