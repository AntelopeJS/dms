<script setup lang="ts">
import {
  DENSITY_CHOICES,
  type DensityChoice,
  RADIUS_CHOICES,
  type RadiusChoice,
} from "../../../utils/designSystemEdits";

defineProps<{
  radius: RadiusChoice | "custom";
  density: DensityChoice | "custom";
  disabled: boolean;
}>();
const emit = defineEmits<{
  radius: [value: RadiusChoice];
  density: [value: DensityChoice];
}>();
const { t } = useI18n();

const CORNER: Record<RadiusChoice, string> = {
  none: "0",
  small: "4px",
  medium: "8px",
  large: "14px",
};
const GAPS: Record<DensityChoice, string> = {
  compact: "2px",
  regular: "4px",
  comfortable: "6px",
};
const CHOICE_CLASS =
  "h-auto flex-col items-center gap-1.5 rounded-md py-2 text-2xs font-normal ring-1 ring-inset";
const PICKED =
  "bg-elevated ring-highlighted text-highlighted font-medium hover:bg-elevated";
const IDLE = "ring-default text-muted hover:bg-elevated";
</script>

<template>
  <div class="flex flex-col gap-4">
    <div role="group" :aria-label="t('dms.mockup.design_system.radius')">
      <h3 class="text-muted mb-1.5 text-xs font-medium">
        {{ t("dms.mockup.design_system.radius") }}
      </h3>
      <div class="grid grid-cols-4 gap-1.5">
        <UButton
          v-for="choice in RADIUS_CHOICES"
          :key="choice"
          color="neutral"
          variant="ghost"
          :class="[CHOICE_CLASS, choice === radius ? PICKED : IDLE]"
          :aria-pressed="choice === radius"
          :disabled="disabled"
          :data-dms-design-radius="choice"
          @click="emit('radius', choice)"
        >
          <span
            class="border-highlighted size-5 border-s-2 border-t-2"
            :style="{ borderTopLeftRadius: CORNER[choice] }"
            aria-hidden="true"
          />
          {{ t(`dms.mockup.design_system.radius_${choice}`) }}
        </UButton>
      </div>
    </div>
    <div role="group" :aria-label="t('dms.mockup.design_system.density')">
      <h3 class="text-muted mb-1.5 text-xs font-medium">
        {{ t("dms.mockup.design_system.density") }}
      </h3>
      <div class="grid grid-cols-3 gap-1.5">
        <UButton
          v-for="choice in DENSITY_CHOICES"
          :key="choice"
          color="neutral"
          variant="ghost"
          :class="[CHOICE_CLASS, choice === density ? PICKED : IDLE]"
          :aria-pressed="choice === density"
          :disabled="disabled"
          :data-dms-design-density="choice"
          @click="emit('density', choice)"
        >
          <span
            class="flex flex-col"
            :style="{ gap: GAPS[choice] }"
            aria-hidden="true"
          >
            <span
              v-for="line in 3"
              :key="line"
              class="h-0.5 w-6 rounded-full bg-current opacity-70"
            />
          </span>
          {{ t(`dms.mockup.design_system.density_${choice}`) }}
        </UButton>
      </div>
    </div>
  </div>
</template>
