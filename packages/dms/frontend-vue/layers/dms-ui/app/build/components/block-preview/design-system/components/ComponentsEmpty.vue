<script setup lang="ts">
/**
 * The Components inspector before a card is selected: what the canvas holds,
 * and how composition works here.
 */
const props = defineProps<{
  /** How many cards each lane holds. */
  lanes: readonly { lane: string; count: number }[];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
</script>

<template>
  <section class="flex flex-col gap-5" role="note" data-dms-components-empty>
    <div class="flex flex-col gap-1.5">
      <h3 class="text-highlighted text-sm font-semibold">
        {{ t(`${K}.inspector_empty_title`) }}
      </h3>
      <p class="text-muted text-xs leading-relaxed">
        {{ t(`${K}.inspector_empty_body`) }}
      </p>
    </div>
    <ul class="grid grid-cols-3 gap-2">
      <li
        v-for="entry in props.lanes"
        :key="entry.lane"
        class="bg-elevated/60 flex flex-col gap-0.5 rounded-xl px-3 py-2.5"
      >
        <span class="text-highlighted text-base font-semibold tabular-nums">
          {{ entry.count }}
        </span>
        <span class="text-muted truncate text-xs">
          {{ t(`${K}.lane_${entry.lane}`) }}
        </span>
      </li>
    </ul>
  </section>
</template>
