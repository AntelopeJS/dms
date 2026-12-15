<script setup lang="ts">
import type { ComponentCard } from "../../../../utils/designComposition";
import ComponentCardModule from "./ComponentCardModule.vue";

/**
 * The body of a block type's or a module component's card, whose name its
 * label shows: its icon and its description as registered, the module a
 * module component comes from.
 */
const props = defineProps<{ card: ComponentCard }>();
const { processI18n } = useTranslation();
</script>

<template>
  <div class="flex items-start gap-3" data-dms-component-card-about>
    <span
      class="bg-elevated text-toned flex size-10 shrink-0 items-center justify-center rounded-xl"
      aria-hidden="true"
    >
      <UIcon :name="props.card.icon" class="size-5" />
    </span>
    <div class="flex min-w-0 flex-1 flex-col gap-1.5">
      <p
        v-if="props.card.description"
        class="text-muted text-xs leading-relaxed"
      >
        {{ processI18n(props.card.description) }}
      </p>
      <ComponentCardModule
        v-if="props.card.module"
        :module="props.card.module"
      />
    </div>
  </div>
</template>
