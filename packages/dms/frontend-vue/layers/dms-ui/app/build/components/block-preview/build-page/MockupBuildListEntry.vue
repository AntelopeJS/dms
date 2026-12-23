<script setup lang="ts">
import type { BuildPick } from "../../../composables/block-preview/useMockupBuildList";

defineProps<{
  pick: BuildPick;
  title: string;
  icon?: string;
  isPicked: boolean;
}>();

const emit = defineEmits<{ pick: [pick: BuildPick] }>();
</script>

<template>
  <li
    class="flex items-center gap-2 px-3"
    :class="isPicked ? 'bg-elevated' : 'hover:bg-elevated/60'"
  >
    <slot name="box" />
    <DmsRowButton
      class="min-w-0 flex-1 gap-3 py-2 hover:bg-transparent"
      :aria-current="isPicked || undefined"
      :data-dms-mockup-build-pick="`${pick.kind}:${pick.id}`"
      @click="emit('pick', pick)"
    >
      <slot name="image">
        <span
          class="border-default bg-muted border-thin grid size-8 shrink-0 place-items-center rounded-sm"
        >
          <UIcon v-if="icon" :name="icon" class="text-muted size-4" />
        </span>
      </slot>
      <span class="min-w-0 flex-1">
        <span class="text-highlighted block truncate text-sm font-medium">
          {{ title }}
        </span>
        <slot />
      </span>
      <slot name="state" />
    </DmsRowButton>
  </li>
</template>
