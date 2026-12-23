<script setup lang="ts">
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import { inPlaceLinkProps } from "../../utils/link";
import MockupShortcutTip from "./MockupShortcutTip.vue";

/**
 * A place of the viewer above the one on screen, in the path of its header:
 * a plain click asks the viewer to go there with `follow`, and a new tab
 * opens the viewer on it. Its tooltip shows the shortcut that leads there.
 */
const props = defineProps<{
  place: "diagram" | "design";
  label: string;
  to: string;
  tip: string;
  shortcut?: MockupShortcutId;
}>();
const emit = defineEmits<{ follow: [] }>();
</script>

<template>
  <MockupShortcutTip :label="props.tip" :shortcut="props.shortcut">
    <UButton
      size="sm"
      color="neutral"
      variant="ghost"
      class="px-1.5"
      :class="props.place === 'diagram' ? 'min-w-8' : 'shrink-0'"
      v-bind="inPlaceLinkProps(props.to, () => emit('follow'))"
      :data-dms-mockup-crumb="props.place"
    >
      <span class="truncate">{{ props.label }}</span>
    </UButton>
  </MockupShortcutTip>
</template>
