<script setup lang="ts">
import { computed } from "vue";
import { CANVAS_COVER_ATTRIBUTE } from "../../composables/block-preview/useCanvasCamera";
import {
  SELECTION_TABS,
  type SelectionTab,
} from "../../utils/mockupSelectionPill";

/**
 * The pill at the top of a canvas tab while something is picked or isolated:
 * its icon and title, the tab's own action, the tab's other actions in its
 * slot, and Focus, which isolates a pick it can and, once it has, reads the
 * tab's Show all. It mounts in a box whose
 * top edge is the bottom of the viewer's top bar, or of the Database view's
 * strip, so it sits at one distance below that edge on every tab. A fit keeps
 * the frames clear of it.
 */
const props = withDefaults(
  defineProps<{
    tab: SelectionTab;
    title: string;
    icon?: string;
    isIsolated: boolean;
    /** Whether the tab's action has something to act on: the Overview always has, the others once the item the pill names is open to inspect. */
    hasAction?: boolean;
    /** Whether Focus can isolate the pick: false for a card the tab's Focus does not draw. */
    canIsolate?: boolean;
  }>(),
  { icon: undefined, hasAction: true, canIsolate: true },
);

const emit = defineEmits<{ action: []; isolate: [] }>();

const { t } = useI18n();
const text = computed(() => SELECTION_TABS[props.tab]);
</script>

<template>
  <div
    class="pointer-events-none absolute inset-x-0 top-13.25 z-40 flex justify-center"
  >
    <div
      role="toolbar"
      class="bg-default ring-default text-highlighted rounded-pill pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 p-1 ps-3 text-sm shadow-md ring"
      :data-dms-selection-pill="tab"
      v-bind="{ [CANVAS_COVER_ATTRIBUTE]: '' }"
    >
      <UIcon
        v-if="props.icon"
        :name="props.icon"
        class="text-primary size-4 shrink-0"
      />
      <span class="max-w-64 truncate font-medium">{{ props.title }}</span>
      <span class="bg-accented mx-1 h-5 w-px shrink-0" />
      <UButton
        v-if="props.hasAction"
        size="xs"
        color="neutral"
        variant="ghost"
        :icon="text.action.icon"
        class="rounded-pill"
        data-dms-selection-action
        @click="emit('action')"
      >
        {{ t(text.action.label) }}
      </UButton>
      <slot />
      <UButton
        v-if="props.canIsolate"
        size="xs"
        color="neutral"
        :variant="props.isIsolated ? 'soft' : 'ghost'"
        icon="i-ph-crosshair"
        class="rounded-pill"
        :aria-pressed="props.isIsolated"
        :data-dms-selection-isolate="props.isIsolated ? 'on' : 'off'"
        @click="emit('isolate')"
      >
        {{
          props.isIsolated ? t(text.showAll) : t("dms.mockup.overview_isolate")
        }}
      </UButton>
    </div>
  </div>
</template>
