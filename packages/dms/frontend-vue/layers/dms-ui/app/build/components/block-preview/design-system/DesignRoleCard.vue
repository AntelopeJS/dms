<script setup lang="ts">
import { computed } from "vue";
import {
  type DesignRole,
  type DesignScheme,
  type DesignValues,
  PALETTE_STEPS,
} from "../../../utils/designSystem";
import { contrastRatio, onFill } from "../../../utils/designSystemView";

/**
 * A colour role on the board: its colour with the palette it points at, the
 * palette's eleven steps, and the "Aa" its solid buttons draw, ink on fill,
 * with their contrast.
 */
const props = defineProps<{
  role: DesignRole;
  palette: string | undefined;
  values: DesignValues;
  scheme: DesignScheme;
}>();
const { t } = useI18n();

const colourVariable = computed(() => `--ui-color-${props.role}-500`);
const colour = computed(() => {
  const values = props.values[props.scheme];
  return Object.hasOwn(values, colourVariable.value)
    ? values[colourVariable.value]
    : undefined;
});
const isLightText = computed(() => {
  const value = colour.value;
  if (value === undefined) return true;
  return (
    (contrastRatio(value, "#ffffff") ?? 0) >=
    (contrastRatio(value, "#000000") ?? 0)
  );
});
const label = computed(() => onFill(props.values, props.role, props.scheme));
const labelText = computed(() =>
  label.value
    ? t("dms.mockup.design_system.on_fill", { ratio: label.value.ratio })
    : "",
);
</script>

<template>
  <div
    class="ring-default overflow-hidden rounded-[calc(var(--ui-radius)*3)] ring-1"
    :data-dms-design-role-card="role"
  >
    <div
      class="flex h-20 flex-col justify-between p-3 transition-colors duration-300"
      :class="isLightText ? 'text-white' : 'text-black'"
      :style="{ background: `var(${colourVariable})` }"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="min-w-0 truncate text-sm font-semibold">
          {{ t(`dms.mockup.design_system.role_${role}`) }}
        </span>
        <UTooltip
          v-if="label"
          :text="labelText"
          :content="{ 'data-dms-chrome': '' }"
        >
          <button
            type="button"
            class="flex h-5 shrink-0 items-center rounded-md px-1.5 text-[11px] leading-none font-semibold ring-1 ring-black/10 outline-offset-2 focus-visible:outline-2 focus-visible:outline-current"
            :style="{ background: label.fill, color: label.ink }"
            :aria-label="labelText"
            :data-dms-design-on-fill="label.ratio"
          >
            Aa
          </button>
        </UTooltip>
      </div>
      <p class="min-w-0 truncate text-xs opacity-85">
        {{ palette }}
        <span class="font-mono">· {{ colour }}</span>
      </p>
    </div>
    <div class="flex h-6" aria-hidden="true">
      <span
        v-for="step in PALETTE_STEPS"
        :key="step"
        class="flex-1 transition-colors duration-300"
        :style="{ background: `var(--ui-color-${role}-${step})` }"
      />
    </div>
  </div>
</template>
