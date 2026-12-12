<script setup lang="ts">
import {
  isBoolean,
  isNumber,
} from "../../../../../dms-core/app/utils/type-check";
import type { MockupInspectorField } from "../../utils/mockupInspector";

/**
 * The slider or the switch of an inspector field, which the inspector loads
 * with the first field that draws one. Emits the new number or boolean.
 */
const props = defineProps<{
  field: MockupInspectorField;
  shown: unknown;
  text: string;
}>();
const emit = defineEmits<{ update: [value: number | boolean] }>();

function emitSlider(next: number | number[] | undefined): void {
  const value = Array.isArray(next) ? next[0] : next;
  if (value !== undefined && Number.isFinite(value)) emit("update", value);
}
</script>

<template>
  <div v-if="props.field.control === 'range'" class="flex items-center gap-2">
    <USlider
      class="min-w-0 flex-1"
      :model-value="
        isNumber(props.shown) ? props.shown : (props.field.option.ui?.min ?? 0)
      "
      :min="props.field.option.ui?.min"
      :max="props.field.option.ui?.max"
      :step="props.field.option.ui?.step"
      :aria-label="props.field.label"
      @update:model-value="emitSlider"
    />
    <span class="text-muted w-10 text-end text-xs tabular-nums">
      {{ props.text }}
    </span>
  </div>
  <USwitch
    v-else
    :model-value="isBoolean(props.shown) ? props.shown : false"
    @update:model-value="emit('update', $event)"
  />
</template>
