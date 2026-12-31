<script setup lang="ts">
import { computed } from "vue";
import type { MockupPageStateEntry } from "../../utils/mockupPageStateEntry";
import { moveRadio, radioTabindex } from "../../utils/radioKeys";

const props = defineProps<{
  /** The page's states, in the spec's order. */
  states: readonly MockupPageStateEntry[];
}>();
/** The state the page is drawn in: the page itself when undefined. The pick lives in the viewer's URL, never in the spec. */
const state = defineModel<string | undefined>({ required: true });

const { t } = useI18n();
const picked = computed(() =>
  state.value === undefined
    ? 0
    : props.states.findIndex(({ name }) => name === state.value) + 1,
);
const description = computed(() => props.states[picked.value - 1]?.description);
</script>

<template>
  <div class="space-y-1.5" data-dms-mockup-page-states>
    <p class="text-muted text-xs font-medium">
      {{ t("dms.mockup.page_states") }}
    </p>
    <div
      class="flex flex-col gap-0.5"
      role="radiogroup"
      :aria-label="t('dms.mockup.page_states')"
      @keydown="moveRadio"
    >
      <UButton
        size="sm"
        color="neutral"
        role="radio"
        icon="i-ph-browser"
        :variant="state === undefined ? 'soft' : 'ghost'"
        :aria-checked="state === undefined"
        :tabindex="radioTabindex(0, picked)"
        data-dms-mockup-page-state=""
        @click="state = undefined"
      >
        {{ t("dms.mockup.page_state_base") }}
      </UButton>
      <UButton
        v-for="(entry, index) in states"
        :key="entry.name"
        size="sm"
        color="neutral"
        role="radio"
        :icon="entry.window ? 'i-ph-app-window' : 'i-ph-stack'"
        :variant="state === entry.name ? 'soft' : 'ghost'"
        :aria-checked="state === entry.name"
        :tabindex="radioTabindex(index + 1, picked)"
        :data-dms-mockup-page-state="entry.name"
        @click="state = entry.name"
      >
        <span class="truncate">{{ entry.title }}</span>
      </UButton>
    </div>
    <p
      v-if="description"
      class="text-muted text-xs"
      data-dms-mockup-page-state-description
    >
      {{ description }}
    </p>
  </div>
</template>
