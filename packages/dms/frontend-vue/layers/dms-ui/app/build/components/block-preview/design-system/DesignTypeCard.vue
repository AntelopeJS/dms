<script setup lang="ts">
import type { FontSlot } from "../../../utils/designSystemEdits";

defineProps<{ font: FontSlot; family: string }>();
const { t } = useI18n();

const SIZES = ["var(--text-xs)", "var(--text-sm)", "var(--text-base)"];
</script>

<template>
  <section
    class="bg-elevated/60 flex flex-col gap-3 rounded-[calc(var(--ui-radius)*3)] p-4"
    :data-dms-design-type-card="font"
  >
    <header class="flex items-baseline justify-between gap-2 text-xs">
      <span class="text-muted font-medium">
        {{ t(`dms.mockup.design_system.font_${font}`) }}
      </span>
      <span class="text-dimmed truncate" data-dms-design-font-name>
        {{ family }}
      </span>
    </header>
    <p
      class="text-highlighted text-end text-7xl leading-none font-medium"
      :style="{ fontFamily: `var(--font-${font})` }"
      aria-hidden="true"
    >
      Aa
    </p>
    <div
      class="text-default flex items-baseline gap-3 overflow-hidden whitespace-nowrap"
      :style="{ fontFamily: `var(--font-${font})` }"
    >
      <span v-for="size in SIZES" :key="size" :style="{ fontSize: size }">
        {{ t(`dms.mockup.design_system.type_sample_${font}`) }}
      </span>
    </div>
  </section>
</template>
