<script setup lang="ts">
import { inject } from "vue";
import { DRAWER_CONTEXT } from "../../composables/block-preview/useDrawerLayout";

/**
 * The button that folds the drawer around it to its rail, or opens it again
 * from the rail. Its icon faces the drawer's side. Outside a drawer there is
 * nothing to fold, and it draws nothing.
 */
const props = defineProps<{ label: string }>();

const drawer = inject(DRAWER_CONTEXT, undefined);
</script>

<template>
  <UButton
    v-if="drawer"
    size="sm"
    color="neutral"
    variant="ghost"
    icon="i-ph-sidebar-simple"
    class="shrink-0"
    :ui="{ leadingIcon: drawer.side === 'right' ? '-scale-x-100' : '' }"
    :aria-label="props.label"
    :aria-expanded="!drawer.collapsed.value"
    data-dms-drawer-toggle
    @click="drawer.toggle()"
  />
</template>
