<script setup lang="ts">
import { computed } from "vue";
import type { DesignValues } from "../../../utils/designSystem";
import { textSteps } from "../../../utils/designSystemView";

/** The design's text steps on the board, smallest first, each drawn at its size with its line height. */
const props = defineProps<{ values: DesignValues }>();
const { t } = useI18n();

const steps = computed(() => textSteps(props.values));
</script>

<template>
  <section
    class="bg-elevated/60 flex flex-col gap-2 rounded-[calc(var(--ui-radius)*3)] p-4"
    data-dms-design-type-card="scale"
  >
    <header class="text-muted text-xs font-medium">
      {{ t("dms.mockup.design_system.scale") }}
    </header>
    <div
      v-for="step in steps"
      :key="step.name"
      class="flex items-baseline gap-3"
      :data-dms-design-text-step="step.name"
    >
      <span class="text-dimmed w-16 shrink-0 font-mono text-[11px]">
        {{ step.name }}
      </span>
      <span
        class="text-highlighted min-w-0 flex-1 truncate"
        :style="{
          fontSize: `var(--${step.name})`,
          lineHeight: `var(--${step.name}--line-height)`,
        }"
      >
        {{ t("dms.mockup.design_system.scale_sample") }}
      </span>
    </div>
  </section>
</template>
