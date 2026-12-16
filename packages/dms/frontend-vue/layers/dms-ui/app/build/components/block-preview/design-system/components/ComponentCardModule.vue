<script setup lang="ts">
import type { CardModule } from "../../../../utils/designComposition";

/** The module a custom component comes from, as a badge in the body of its card. */
const props = defineProps<{ module: CardModule }>();
const { processI18n } = useTranslation();
</script>

<template>
  <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
    <UBadge
      color="neutral"
      variant="soft"
      size="sm"
      icon="i-ph-puzzle-piece"
      :label="processI18n(props.module.title)"
      data-dms-component-card-module
    />
  </div>
</template>
