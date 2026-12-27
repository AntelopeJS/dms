<script setup lang="ts">
import { hexColor } from "../../../build/utils/tone";

interface InputColorProps {
  id?: string;
  placeholder?: string;
  disabled?: boolean;
}

const props = defineProps<InputColorProps>();
const { t } = useI18n();

const {
  color,
  highlight,
  ariaAttrs,
  emitFormBlur,
  emitFormChange,
  emitFormInput,
} = useFormField(props);
const invalid = computed(() => color.value === "error");
const modelValue = defineModel<string | null | undefined>();

const validColor = computed(() => hexColor(modelValue.value));
const hasColor = computed(() => validColor.value !== undefined);

const handlePickerInput = (value: string) => {
  modelValue.value = value;
  emitFormChange();
};

const handleTextInput = (value: string | number) => {
  const next = String(value).trim();
  modelValue.value = next === "" ? undefined : next;
  emitFormInput();
};
</script>

<template>
  <div class="flex items-center gap-2">
    <UPopover :disabled="props.disabled">
      <UButton
        color="neutral"
        variant="ghost"
        :disabled="props.disabled"
        :aria-label="t('dms.form.color.picker')"
        class="border-thin size-8 shrink-0 rounded-md bg-(--dms-bg-field) p-0.5 shadow-(--dms-control-shadow) hover:bg-(--dms-bg-field) focus-visible:outline-3 focus-visible:outline-offset-0 disabled:opacity-50"
        :class="
          invalid
            ? 'border-error focus-visible:border-error focus-visible:outline-(--dms-error-tint)'
            : 'border-accented focus-visible:border-primary focus-visible:outline-(--dms-accent-tint-strong)'
        "
      >
        <span
          aria-hidden="true"
          class="size-full rounded-sm"
          :class="!hasColor && 'border-accented border-thin border-dashed'"
          :style="hasColor ? { backgroundColor: validColor } : undefined"
        />
      </UButton>
      <template #content>
        <UColorPicker
          class="p-2"
          :model-value="validColor"
          @update:model-value="handlePickerInput"
        />
      </template>
    </UPopover>
    <UInput
      :id="props.id"
      :model-value="modelValue ?? ''"
      :color="color"
      :highlight="highlight"
      v-bind="ariaAttrs"
      :placeholder="props.placeholder ?? '#rrggbb'"
      :disabled="props.disabled"
      class="flex-1"
      :ui="{ base: 'font-label' }"
      @update:model-value="handleTextInput"
      @blur="emitFormBlur"
    />
  </div>
</template>
