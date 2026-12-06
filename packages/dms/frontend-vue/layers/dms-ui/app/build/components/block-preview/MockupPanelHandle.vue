<script setup lang="ts">
import { computed } from "vue";
import type { MockupPanelSide } from "../../composables/block-preview/useMockupPanels";
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import MockupShortcutTip from "./MockupShortcutTip.vue";

/** What a handle shows for its side: the panel's label and shortcut, the caret into the canvas, and the edge it sits on. */
const HANDLES: Record<
  MockupPanelSide,
  {
    label: string;
    shortcut: MockupShortcutId;
    icon: string;
    classes: string;
  }
> = {
  left: {
    label: "dms.mockup.edit_panel",
    shortcut: "left_panel",
    icon: "i-ph-caret-right",
    classes: "start-0 rounded-e-lg border-s-0",
  },
  right: {
    label: "dms.mockup.inspector",
    shortcut: "right_panel",
    icon: "i-ph-caret-left",
    classes: "end-0 rounded-s-lg border-e-0",
  },
};

/**
 * A tab flush on one edge of the canvas that opens the panel of that side
 * while it is closed.
 */
const props = defineProps<{ side: MockupPanelSide }>();
const emit = defineEmits<{ open: [] }>();

const { t } = useI18n();
const handle = computed(() => HANDLES[props.side]);
</script>

<template>
  <MockupShortcutTip :label="t(handle.label)" :shortcut="handle.shortcut">
    <button
      type="button"
      class="border-default bg-default text-muted hover:bg-elevated hover:text-highlighted focus-visible:ring-primary absolute top-1/2 z-40 flex h-16 w-5 -translate-y-1/2 cursor-pointer items-center justify-center border shadow-sm focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      :class="handle.classes"
      :aria-label="t(handle.label)"
      :data-dms-mockup-panel-handle="props.side"
      @click="emit('open')"
    >
      <UIcon :name="handle.icon" class="size-4" aria-hidden="true" />
    </button>
  </MockupShortcutTip>
</template>
