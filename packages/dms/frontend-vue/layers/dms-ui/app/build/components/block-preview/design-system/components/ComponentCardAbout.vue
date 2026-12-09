<script setup lang="ts">
import type { ComponentCard } from "../../../../utils/designComposition";

/**
 * The body of a block type's or a module component's card, whose name its
 * label shows: its icon and its description as registered, the module a
 * module component comes from, and a mark on one that declares no level yet.
 */
const props = defineProps<{ card: ComponentCard }>();
const { t } = useI18n();
const { processI18n } = useTranslation();
const K = "dms.mockup.design_system";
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
      <div
        v-if="props.card.module"
        class="flex flex-wrap items-center gap-1.5 pt-0.5"
      >
        <UBadge
          color="neutral"
          variant="soft"
          size="sm"
          icon="i-ph-puzzle-piece"
          :label="processI18n(props.card.module.title)"
          data-dms-component-card-module
        />
        <UBadge
          v-if="props.card.isUntagged"
          color="warning"
          variant="soft"
          size="sm"
          :label="t(`${K}.untagged`)"
          data-dms-component-card-untagged
        />
      </div>
    </div>
  </div>
</template>
