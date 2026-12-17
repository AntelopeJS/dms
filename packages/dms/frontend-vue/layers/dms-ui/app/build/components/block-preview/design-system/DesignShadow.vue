<script setup lang="ts">
import type { ShadowStyle } from "@antelopejs/dms-design";
import { SHADOW_STYLES } from "../../../utils/designComponents";
import {
  type DesignChange,
  shadowChange,
} from "../../../utils/designSystemEdits";

/**
 * The shadow of the cards and the controls as one choice: a preset for each
 * style, drawing a small sample of its shadow, which gives both the same
 * style. The preset lit is the style the two share, none while they differ,
 * which the Components tuner sets one by one.
 */
const { t } = useI18n();

defineProps<{
  /** The style the cards and the controls share, undefined while they differ. */
  current: ShadowStyle | undefined;
  disabled: boolean;
}>();
const emit = defineEmits<{ commit: [change: DesignChange] }>();

/** The shadow each style draws on its sample: the variable the design system gives it. */
const SAMPLE_SHADOWS = new Map([
  ["soft", "shadow-(--dms-shadow-card)"],
  ["none", "shadow-none"],
  ["hard", "shadow-(--dms-shadow-hard)"],
  ["diffuse", "shadow-(--dms-shadow-diffuse)"],
  ["glow", "shadow-(--dms-shadow-glow)"],
]);
</script>

<template>
  <div role="group" :aria-label="t('dms.mockup.design_system.shadow')">
    <div class="mb-1.5 flex items-baseline justify-between gap-2">
      <h3 class="text-muted text-xs font-medium">
        {{ t("dms.mockup.design_system.shadow") }}
      </h3>
      <span
        v-if="current === undefined"
        class="text-highlighted text-xs"
        data-dms-design-readout="shadow"
      >
        {{ t("dms.mockup.design_system.shadow_mixed") }}
      </span>
    </div>
    <div class="grid grid-cols-5 gap-1.5">
      <UButton
        v-for="choice in SHADOW_STYLES"
        :key="choice"
        color="neutral"
        variant="ghost"
        class="text-2xs flex-col items-center gap-2 rounded-md px-1 py-2 font-normal ring ring-inset"
        :class="
          choice === current
            ? 'bg-elevated ring-highlighted text-highlighted hover:bg-elevated font-medium'
            : 'ring-default text-muted hover:bg-elevated'
        "
        :aria-pressed="choice === current"
        :disabled="disabled"
        :data-dms-design-shadow="choice"
        @click="emit('commit', shadowChange(choice))"
      >
        <span
          class="bg-default ring-default size-5 rounded-sm ring ring-inset"
          :class="SAMPLE_SHADOWS.get(choice)"
          aria-hidden="true"
          data-dms-design-shadow-sample
        />
        {{ t(`dms.mockup.design_system.shadow_${choice}`) }}
      </UButton>
    </div>
  </div>
</template>
