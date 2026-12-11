<script setup lang="ts">
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import MockupShortcutTip from "./MockupShortcutTip.vue";

defineOptions({ inheritAttrs: false });
defineProps<{
  /** What the button is named, and its tooltip. */
  label: string;
  /** The shortcut shown in the tooltip, when the exit has one. */
  shortcut?: MockupShortcutId;
}>();
const emit = defineEmits<{ close: [] }>();
</script>

<template>
  <div class="absolute end-3 top-3 z-40">
    <MockupShortcutTip :label="label" :shortcut="shortcut">
      <UButton
        size="xl"
        color="neutral"
        variant="outline"
        icon="i-ph-x-bold"
        class="rounded-full shadow-md"
        :aria-label="label"
        v-bind="$attrs"
        @click="emit('close')"
      />
    </MockupShortcutTip>
  </div>
</template>
