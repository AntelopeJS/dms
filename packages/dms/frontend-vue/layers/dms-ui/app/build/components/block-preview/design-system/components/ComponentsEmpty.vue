<script setup lang="ts">
import { COMPONENTS_CANVAS_KEYS } from "../../../../utils/componentsCanvasWalk";

/**
 * The Components inspector before a card is selected: what the canvas holds,
 * how composition works here, and the gestures and keys that move around it.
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
    <div
      class="border-default flex flex-col gap-2 border-t pt-4"
      data-dms-components-keys
    >
      <p class="text-muted text-xs">{{ t(`${K}.keys_click`) }}</p>
      <ul class="flex flex-col gap-2">
        <li
          v-for="item in COMPONENTS_CANVAS_KEYS"
          :key="item.id"
          class="text-muted flex items-center gap-2.5 text-xs"
        >
          <span class="flex shrink-0 gap-0.5">
            <UKbd v-for="key in item.keys" :key="key" :value="key" />
          </span>
          {{ t(`${K}.keys_${item.id}`) }}
        </li>
      </ul>
    </div>
  </section>
</template>
