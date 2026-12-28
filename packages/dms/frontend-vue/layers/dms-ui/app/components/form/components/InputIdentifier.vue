<script setup lang="ts">
import { useFormField } from "@nuxt/ui/composables/useFormField";
import { useControlError } from "../../../composables/form/useControlError";
import {
  formatIdentifier,
  type IdentifierKind,
  identifierErrorKey,
  readIdentifier,
} from "../../../build/utils/legalIdentifier";

interface InputIdentifierProps {
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Which identifier the field holds, and so which rule it checks. */
  identifier: IdentifierKind;
  /** `vat_number`: the country a number typed without its code is read in. */
  defaultCountry?: string;
  /** `company_number`: the country whose register the number belongs to. */
  country?: string;
}

const props = defineProps<InputIdentifierProps>();
const model = defineModel<string | null | undefined>();
const { t } = useI18n();
const { report } = useControlError();
const {
  id,
  size,
  color,
  highlight,
  disabled,
  ariaAttrs,
  emitFormBlur,
  emitFormInput,
} = useFormField(props);

const text = ref("");
let emitted: string | null | undefined;

function shown(value: string | null | undefined): string {
  return value ? formatIdentifier(value, props) : "";
}

text.value = shown(model.value);

watch(model, (value) => {
  if (value === emitted) return;
  emitted = value;
  text.value = shown(value);
  report(undefined);
});

function onInput(next: string | number | null | undefined): void {
  text.value = String(next ?? "");
  const read = readIdentifier(text.value, props);
  emitted = read ?? text.value.trim();
  model.value = emitted;
  emitFormInput();
  if (read !== undefined || !text.value.trim()) report(undefined);
}

function onBlur(): void {
  const read = readIdentifier(text.value, props);
  if (read !== undefined) text.value = shown(read);
  report(
    read === undefined && text.value.trim()
      ? t(identifierErrorKey(props.identifier))
      : undefined,
  );
  emitFormBlur();
}
</script>

<template>
  <UInput
    v-bind="ariaAttrs"
    :id="id"
    :model-value="text"
    autocomplete="off"
    spellcheck="false"
    :placeholder="props.placeholder"
    :size="size"
    :color="color"
    :highlight="highlight"
    :disabled="disabled"
    class="w-full"
    :ui="{ base: 'tabular-nums uppercase' }"
    :data-identifier="props.identifier"
    @update:model-value="onInput"
    @blur="onBlur"
  />
</template>
