<script setup lang="ts">
import { ownValue } from "#dms-core/app/utils/own-value";
import { pageLink } from "../../composables/page/pageUrlValues";
import { resolveDataComponent } from "../../utils/dataComponent";
import { isObject, isString } from "#dms-core/app/utils/type-check";
import type {
  FormField,
  FormFieldReadonly,
} from "../../../composables/form/types/field";
import {
  fieldErrorPattern,
  injectFormEntryContext,
} from "../../composables/form/formEntryContext";
import {
  formErrorsInjectionKey,
  formLoadingInjectionKey,
} from "@nuxt/ui/composables/useFormField";
import DmsFormErrorText from "./FormErrorText.vue";
import DmsFormFieldNotes from "./FormFieldNotes.vue";
import { readonlyFieldValue } from "../../composables/form/readonlyValue";
import { useDeclaredFieldProps } from "../../composables/form/fieldComponentProps";

interface FormFieldControlProps {
  field: FormField;
}

const props = defineProps<FormFieldControlProps>();
const context = injectFormEntryContext();
const { state, initialValues, loading } = context;
const { processI18n } = useTranslation();

const isDisabled = computed(() => context.isFieldDisabled(props.field));

const isSubmitting = inject(formLoadingInjectionKey, null);

const READS_AS_CONTROL = new Set(["array", "key_value"]);
const TITLED_CONTROLS = new Set(["dms-boolean-card"]);
const hasRows = (value: (typeof state)["value"][string]): boolean =>
  !!value && isObject(value) && Object.keys(value).length > 0;
const showsDisplay = computed(
  () =>
    isDisabled.value &&
    !!props.field.type &&
    !TITLED_CONTROLS.has(props.field.component.componentName ?? "") &&
    !(
      READS_AS_CONTROL.has(props.field.type) &&
      hasRows(ownValue(state.value, props.field.id))
    ),
);
function isLocaleTexts(value: unknown): value is Record<string, string> {
  return (
    isObject(value) &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(isString)
  );
}
const localeTexts = computed(() => {
  const value = ownValue(state.value, props.field.id);
  return isLocaleTexts(value) ? value : undefined;
});
/** A list keeps its rows in place during a save, where disabled it reads as a table. */
const isLocked = computed(
  () =>
    isDisabled.value ||
    (!!isSubmitting?.value && !READS_AS_CONTROL.has(props.field.type ?? "")),
);
const component = computed(() =>
  resolveDataComponent(props.field.component, resolveDmsComponent),
);

const hint = computed(() =>
  props.field.hint && !isDisabled.value
    ? processI18n(props.field.hint)
    : undefined,
);

const formErrors = inject(formErrorsInjectionKey, null);
const hasError = computed(() => {
  const pattern = fieldErrorPattern(props.field.id);
  return !!formErrors?.value.some((error) => pattern.test(error.name ?? ""));
});

const { getDataType } = useDataTypes();
const readonlyValue = computed(() =>
  readonlyFieldValue(
    ownValue(state.value, props.field.id),
    initialValues.value
      ? ownValue(initialValues.value, props.field.id)
      : undefined,
    props.field.type ? getDataType(props.field.type) : undefined,
    props.field.component.options,
  ),
);

const readonly = computed<FormFieldReadonly>(() =>
  isObject(props.field.readonly) ? props.field.readonly : {},
);

const rendered = computed(() => (showsDisplay.value ? null : component.value));
const { isReady, offer } = await useDeclaredFieldProps(rendered);
const offered = computed(() =>
  offer({
    initialValue: initialValues.value
      ? ownValue(initialValues.value, props.field.id)
      : undefined,
    loading: loading.value,
    componentId: context.componentId,
    pageId: context.pageId,
    routeParams: context.routeParams,
  }),
);
</script>

<template>
  <!-- One explicit column (minmax(0, 1fr)): an implicit one grows to its
       widest content, a long date or select label, past a narrow card. -->
  <div class="grid min-w-0 grid-cols-1 gap-1.5">
    <DmsLocalizedField
      v-if="field.localized"
      :model-value="localeTexts"
      :field
      :initial-values="initialValues"
      :loading
      :component-id="context.componentId"
      :page-id="context.pageId"
      @update:model-value="state[field.id] = $event"
    />

    <UFormField
      v-else
      :name="field.id"
      :error-pattern="fieldErrorPattern(field.id)"
      :data-field="field.id"
      :help="hint"
    >
      <div
        v-if="showsDisplay"
        class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
      >
        <DmsDisplayValue
          :model-value="readonlyValue"
          :type="field.type"
          :loading
          :label="field.label ? processI18n(field.label) : undefined"
          :row="state"
          class="min-w-0"
          v-bind="field.component.options || {}"
        />
        <DmsStatusPill
          v-if="readonly.badge"
          :tone="readonly.badge.tone"
          :label="processI18n(readonly.badge.label)"
        />
        <DmsAutoLink
          v-if="readonly.link"
          :to="pageLink(readonly.link.to)"
          class="text-primary ms-auto text-xs font-medium"
        >
          {{ processI18n(readonly.link.label) }}
        </DmsAutoLink>
      </div>
      <Component
        :is="component"
        v-else-if="isReady"
        :id="field.id"
        v-model="state[field.id]"
        :disabled="isLocked"
        class="w-full"
        v-bind="{ ...offered, ...field.component.options }"
      />
      <template v-if="hasError" #error="{ error }">
        <DmsFormErrorText :error />
      </template>
    </UFormField>

    <DmsFormFieldNotes :field />
  </div>
</template>
