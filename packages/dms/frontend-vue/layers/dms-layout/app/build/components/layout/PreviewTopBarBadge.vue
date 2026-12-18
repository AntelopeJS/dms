<script setup lang="ts">
import { DMS_TONE_SOLID } from "#dms-ui/app/entries/utils/tone";
import { formatBadgeCount } from "../notification/badgeCount";

/**
 * What a top bar button of a mockup carries over its corner: a dot, or a
 * count drawn as the bell draws its own (`99+` past 99).
 */
interface PreviewTopBarBadgeProps {
  badge: "dot" | number;
}

defineProps<PreviewTopBarBadgeProps>();
</script>

<template>
  <span
    v-if="badge === 'dot'"
    data-dms-preview-top-bar-dot
    class="bg-primary rounded-pill absolute top-0.5 right-0.5 size-2 ring-2 ring-(--ui-bg-muted)"
  />
  <span
    v-else
    data-dms-preview-top-bar-count
    :class="DMS_TONE_SOLID.neutral"
    class="text-3xs rounded-pill absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center px-1 leading-none font-semibold ring-2 ring-(--ui-bg-muted)"
  >
    {{ formatBadgeCount(badge) }}
  </span>
</template>
