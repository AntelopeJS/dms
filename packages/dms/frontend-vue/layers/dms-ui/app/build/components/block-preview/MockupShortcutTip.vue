<script setup lang="ts">
import { computed } from "vue";
import { useMockupShortcutKeys } from "../../composables/block-preview/useMockupShortcutKeys";
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import DmsDisabledReason from "../button/DisabledReason.vue";

/**
 * A tooltip for a control of the viewer: what it does, and the keys of its
 * shortcut as badges, read from the shortcuts table, when it has one. A
 * control that cannot be used says why instead, `disabledReason`, which a
 * disabled button could not show on its own.
 */
const props = defineProps<{
  label: string;
  shortcut?: MockupShortcutId;
  disabledReason?: string;
}>();

const { keysOf } = useMockupShortcutKeys();
const keys = computed(() => (props.shortcut ? keysOf(props.shortcut) : []));
</script>

<template>
  <DmsDisabledReason v-if="disabledReason" :reason="disabledReason">
    <slot />
  </DmsDisabledReason>
  <UTooltip v-else :text="label" :kbds="keys">
    <slot />
  </UTooltip>
</template>
