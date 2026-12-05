<script setup lang="ts">
import type { Slot } from "vue";
interface RolePanelHeadProps {
  icon: string;
  /** Id of the heading, named by the panel's `aria-labelledby`. */
  titleId: string;
  /** Mono detail after the name (its members). */
  meta?: string;
}

const props = withDefaults(defineProps<RolePanelHeadProps>(), {
  meta: undefined,
});

interface RolePanelHeadSlots {
  /** The role's name, and what follows it (a lock). */
  default: Slot;
}

defineSlots<RolePanelHeadSlots>();
</script>

<template>
  <div class="flex min-w-0 items-center gap-3 py-1.5">
    <DmsIconWell :icon="props.icon" size="md" />
    <h2
      :id="props.titleId"
      class="text-highlighted flex min-w-0 flex-wrap items-center gap-2 text-sm leading-tight font-semibold tracking-[-0.01em]"
    >
      <slot />
      <span
        v-if="props.meta"
        class="text-dimmed text-2xs font-mono font-medium"
      >
        {{ props.meta }}
      </span>
    </h2>
  </div>
</template>
