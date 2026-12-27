<script setup lang="ts">
import {
  DENSITY_CHOICES,
  DENSITY_PRESETS,
  type DensityChoice,
  type DesignChange,
  RADIUS_CHOICES,
  RADIUS_PRESETS,
  RADIUS_SCALE,
  type RadiusChoice,
} from "../../../utils/designSystemEdits";
import DesignPresetSlider from "./DesignPresetSlider.vue";

/** The density slider's scale, in % of normal. */
const DENSITY_SCALE = { min: 80, max: 130, step: 2 } as const;

/** The `ui.radius` of each radius preset, in px. */
const RADII = {
  none: RADIUS_PRESETS.none.ui,
  small: RADIUS_PRESETS.small.ui,
  medium: RADIUS_PRESETS.medium.ui,
  large: RADIUS_PRESETS.large.ui,
} satisfies Record<RadiusChoice, number>;

defineProps<{
  /** The corner radius `design/` holds, in px. */
  radiusPx: number;
  /** The density `design/` holds, in % of normal. */
  densityPercent: number;
  disabled: boolean;
  /** Writes a change, and settles once it is written or refused. */
  write: (change: DesignChange) => Promise<void>;
  /** Drops the change previewed, and settles once the writes under way did. */
  cancel: () => Promise<void>;
}>();
const emit = defineEmits<{ preview: [change: DesignChange] }>();
const { t } = useI18n();

/** The corner each radius preset draws on its button. */
const CORNER: Record<RadiusChoice, string> = {
  none: "0",
  small: "4px",
  medium: "8px",
  large: "14px",
};
/** The gap each density preset draws between the lines of its button. */
const GAPS: Record<DensityChoice, string> = {
  compact: "2px",
  regular: "4px",
  comfortable: "6px",
};

const radiusChange = (px: number): DesignChange => ({ kind: "radius", px });
const densityChange = (percent: number): DesignChange => ({
  kind: "density",
  percent,
});
</script>

<template>
  <div class="flex flex-col gap-4">
    <DesignPresetSlider
      name="radius"
      :label="t('dms.mockup.design_system.radius')"
      :choices="RADIUS_CHOICES"
      :presets="RADII"
      :value="radiusPx"
      :scale="RADIUS_SCALE"
      unit="px"
      :custom-label="t('dms.mockup.design_system.radius_custom')"
      :disabled="disabled"
      :write="(px) => write(radiusChange(px))"
      :cancel="cancel"
      @preview="emit('preview', radiusChange($event))"
    >
      <template #choice="{ choice }">
        <span
          class="border-highlighted border-s-thick border-t-thick size-5"
          :style="{ borderTopLeftRadius: CORNER[choice] }"
          aria-hidden="true"
        />
        {{ t(`dms.mockup.design_system.radius_${choice}`) }}
      </template>
    </DesignPresetSlider>
    <DesignPresetSlider
      name="density"
      :label="t('dms.mockup.design_system.density')"
      :choices="DENSITY_CHOICES"
      :presets="DENSITY_PRESETS"
      :value="densityPercent"
      :scale="DENSITY_SCALE"
      unit="%"
      :custom-label="t('dms.mockup.design_system.density_custom')"
      :disabled="disabled"
      :write="(percent) => write(densityChange(percent))"
      :cancel="cancel"
      @preview="emit('preview', densityChange($event))"
    >
      <template #choice="{ choice }">
        <span
          class="flex flex-col"
          :style="{ gap: GAPS[choice] }"
          aria-hidden="true"
        >
          <span
            v-for="line in 3"
            :key="line"
            class="rounded-pill h-0.5 w-6 bg-current opacity-70"
          />
        </span>
        {{ t(`dms.mockup.design_system.density_${choice}`) }}
      </template>
    </DesignPresetSlider>
  </div>
</template>
