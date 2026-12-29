<script setup lang="ts">
import type {
  InputProps,
  InputEmits,
  InputSlots,
} from "@nuxt/ui/components/Input.vue";
import { useForwardPropsEmits } from "reka-ui";
import { FORM_VALIDATOR_KEY } from "../../../composables/form/types/validation";
import DmsPasswordInput from "../../../build/components/form/PasswordInput.vue";

const props = defineProps<
  InputProps & {
    confirmPassword?: boolean;
    confirmPlaceholder?: string;
  }
>();
const emits = defineEmits<InputEmits>();
const slots = defineSlots<InputSlots>();

const forwarded = useForwardPropsEmits(props, emits);

const passwordBindings = computed(() => {
  const {
    "onUpdate:modelValue": _onUpdate,
    confirmPassword: _confirmPassword,
    confirmPlaceholder: _confirmPlaceholder,
    ...rest
  } = forwarded.value;
  return rest;
});

function updateValue(value: InputProps["modelValue"]): void {
  if (value !== undefined) emits("update:modelValue", value);
}

const { processI18n } = useTranslation();

const passwordVisibility = ref(false);
const confirmValue = ref("");

const confirmPropsFiltered = computed(() => {
  const {
    id: _id,
    modelValue: _modelValue,
    confirmPassword: _confirmPassword,
    confirmPlaceholder: _confirmPlaceholder,
    ...rest
  } = props;
  return rest;
});

const confirmInputId = computed(() =>
  props.id ? `${props.id}-confirm` : undefined,
);

const hasMismatch = computed(() => {
  if (!props.confirmPassword) return false;
  const password = String(props.modelValue ?? "");
  if (!password) return false;
  return password !== confirmValue.value;
});

const registerValidator = inject(FORM_VALIDATOR_KEY, null);

if (registerValidator) {
  const unregister = registerValidator(() => !hasMismatch.value);
  onUnmounted(unregister);
}
</script>

<template>
  <div class="grid gap-2">
    <DmsPasswordInput
      v-bind="passwordBindings"
      v-model:visible="passwordVisibility"
      @update:model-value="updateValue"
    >
      <template v-for="(_, name) in slots" #[name]="slotProps" :key="name">
        <slot :name="name" v-bind="slotProps" />
      </template>
    </DmsPasswordInput>
    <template v-if="props.confirmPassword">
      <DmsPasswordInput
        :id="confirmInputId"
        v-bind="confirmPropsFiltered"
        v-model="confirmValue"
        v-model:visible="passwordVisibility"
        :placeholder="
          props.confirmPlaceholder
            ? processI18n(props.confirmPlaceholder)
            : undefined
        "
        :aria-label="
          props.confirmPlaceholder
            ? undefined
            : $t('dms.form.input.confirm_password')
        "
        :invalid="hasMismatch"
      >
        <template v-for="(_, name) in slots" #[name]="slotProps" :key="name">
          <slot :name="name" v-bind="slotProps" />
        </template>
      </DmsPasswordInput>
      <p v-if="hasMismatch" class="text-error text-sm">
        {{ $t("dms.form.validation.password_mismatch") }}
      </p>
    </template>
  </div>
</template>
