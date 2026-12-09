<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import {
  colorHex,
  isSameColor,
  seedColor,
} from "../../../utils/designSystemView";
import DesignColorField from "./DesignColorField.vue";

/**
 * The seed colour (D39), a theme made from one colour: the field edits a
 * colour waiting to be applied, nothing written, and Apply asks to see it
 * first. It opens on the colour primary was made from, else primary's 500.
 */
const props = defineProps<{ design: DesignSystem; disabled?: boolean }>();
const emit = defineEmits<{ apply: [hex: string] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const { snapshot } = props.design;
const current = computed(
  () =>
    seedColor(snapshot.value?.document, "primary") ??
    snapshot.value?.values.light["--ui-color-primary-500"],
);
const pending = ref(current.value ?? "");
watch(current, (value) => (pending.value = value ?? ""));

const hex = computed(() => colorHex(pending.value));
const canApply = computed(
  () => hex.value !== undefined && !isSameColor(hex.value, current.value),
);
</script>

<template>
  <div class="flex items-center gap-2" data-dms-design-seed>
    <DesignColorField
      v-model="pending"
      :value="current"
      :label="t(`${K}.seed`)"
      :picker-label="t(`${K}.seed_picker`)"
      :disabled="disabled"
    />
    <UButton
      size="sm"
      color="neutral"
      variant="outline"
      :label="t(`${K}.seed_apply`)"
      :disabled="disabled || !canApply"
      data-dms-design-seed-apply
      @click="hex && emit('apply', hex)"
    />
  </div>
</template>
