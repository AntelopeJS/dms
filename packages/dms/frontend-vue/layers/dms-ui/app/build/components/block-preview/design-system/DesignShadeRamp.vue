<script setup lang="ts">
import { ref, watch } from "vue";
import {
  type DesignRole,
  PALETTE_STEPS,
  type PaletteStep,
} from "../../../utils/designSystem";
import DesignColorField from "./DesignColorField.vue";

/**
 * The eleven shades of a role, each a chip that opens a colour field for
 * that one shade, written as soon as it is chosen. A dot marks a shade
 * edited by hand; Reset gives the role back the shades of the colour or
 * the palette it was made from.
 */
const props = defineProps<{
  role: DesignRole;
  shades: Partial<Record<PaletteStep, string>>;
  edited: readonly PaletteStep[];
  disabled: boolean;
}>();
const emit = defineEmits<{
  shade: [step: PaletteStep, hex: string];
  reset: [];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const selected = ref<PaletteStep>();
const text = ref("");
watch(
  () => (selected.value ? props.shades[selected.value] : undefined),
  (value) => (text.value = value ?? ""),
);

function commit(hex: string): void {
  if (selected.value) emit("shade", selected.value, hex);
}

function select(step: PaletteStep): void {
  selected.value = selected.value === step ? undefined : step;
}
</script>

<template>
  <div class="flex flex-col gap-1.5" :data-dms-design-shades="role">
    <div class="grid grid-cols-11 gap-0.5">
      <UButton
        v-for="step in PALETTE_STEPS"
        :key="step"
        color="neutral"
        variant="ghost"
        class="relative h-6 rounded p-0 hover:opacity-90"
        :class="
          step === selected
            ? 'ring-highlighted ring-2 ring-offset-1 ring-offset-(--ui-bg)'
            : 'ring-default ring-1'
        "
        :style="{ background: shades[step] }"
        :title="step"
        :aria-label="t(`${K}.shade_label`, { step })"
        :aria-pressed="step === selected"
        :disabled="disabled"
        :data-dms-design-shade="step"
        :data-dms-design-shade-edited="edited.includes(step) ? '' : undefined"
        @click="select(step)"
      >
        <span
          v-if="edited.includes(step)"
          class="bg-default ring-inverted absolute end-0.5 top-0.5 size-1.5 rounded-full ring-1"
          aria-hidden="true"
        />
      </UButton>
    </div>
    <div v-if="selected" class="flex items-center gap-2">
      <span class="text-muted text-xs">
        {{ t(`${K}.shade_label`, { step: selected }) }}
      </span>
      <DesignColorField
        v-model="text"
        :value="shades[selected]"
        :label="t(`${K}.shade_label`, { step: selected })"
        :picker-label="t(`${K}.shade_picker`, { step: selected })"
        :disabled="disabled"
        data-dms-design-shade-color
        @commit="commit"
      />
    </div>
    <UButton
      v-if="edited.length > 0"
      size="xs"
      color="neutral"
      variant="link"
      class="self-start px-0"
      :label="t(`${K}.shade_reset`)"
      :disabled="disabled"
      data-dms-design-shades-reset
      @click="emit('reset')"
    />
  </div>
</template>
