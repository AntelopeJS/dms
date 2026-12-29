<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { isString } from "#dms-core/app/utils/type-check";
import type { InputProps, InputSlots } from "@nuxt/ui/components/Input.vue";
import { mergeSlotClass } from "../../utils/slotClass";

interface PasswordInputProps {
  /** Rings the field in the error ink and marks it invalid. */
  invalid?: boolean;
  /** The lock icon before the value. */
  hasLockIcon?: boolean;
  disabled?: boolean;
  /** Classes of the field's parts, merged over its own; a function gets its own with the defaults. */
  ui?: InputProps["ui"];
}

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<PasswordInputProps>(), {
  invalid: false,
  hasLockIcon: false,
  disabled: false,
});

/** `trailing` is drawn before the button that shows the value, not in its place. */
const slots = defineSlots<InputSlots>();

const model = defineModel<InputProps["modelValue"]>();
/** Whether the value shows in clear; shared by a password and its confirmation. */
const isVisible = defineModel<boolean>("visible", { default: false });

const LOCK_ICON = "i-ph-lock-simple";
const SHOW_ICON = "i-ph-eye";
const HIDE_ICON = "i-ph-eye-slash";
const INVALID_BINDINGS = {
  color: "error",
  highlight: true,
  "aria-invalid": true,
} as const;

const TRAILING_UI = { base: "", trailing: "pe-1" };
const TRAILING_SLOT_UI = { base: "pe-16", trailing: "gap-1.5 pe-1" };

const attrs = useAttrs();
const controlledId = computed(() =>
  isString(attrs.id) ? attrs.id : undefined,
);
const { t } = useI18n();

const inputBindings = computed(() => ({
  ...attrs,
  type: isVisible.value ? "text" : "password",
  ...(props.invalid && INVALID_BINDINGS),
  ...(props.hasLockIcon && { icon: LOCK_ICON }),
}));

function fieldUi(): InputProps["ui"] {
  const own = slots.trailing ? TRAILING_SLOT_UI : TRAILING_UI;
  return {
    ...props.ui,
    base: mergeSlotClass(own.base, props.ui?.base),
    trailing: mergeSlotClass(own.trailing, props.ui?.trailing),
  };
}

const toggleAriaLabel = computed(() =>
  t(
    isVisible.value
      ? "dms.form.input.hide_password"
      : "dms.form.input.show_password",
  ),
);
</script>

<template>
  <UInput
    v-bind="inputBindings"
    v-model="model"
    :disabled="props.disabled"
    class="w-full"
    :ui="fieldUi()"
  >
    <template v-if="slots.leading" #leading="slotProps">
      <slot name="leading" v-bind="slotProps" />
    </template>
    <template #default="slotProps">
      <slot v-bind="slotProps" />
    </template>
    <template #trailing="slotProps">
      <slot name="trailing" v-bind="slotProps" />
      <UButton
        color="neutral"
        variant="ghost"
        size="xs"
        square
        :icon="isVisible ? HIDE_ICON : SHOW_ICON"
        :aria-label="toggleAriaLabel"
        :aria-pressed="isVisible"
        :aria-controls="controlledId"
        :disabled="props.disabled"
        @click="isVisible = !isVisible"
      />
    </template>
  </UInput>
</template>
