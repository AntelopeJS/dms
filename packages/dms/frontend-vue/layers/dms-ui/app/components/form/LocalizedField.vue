<script setup lang="ts">
import { ownValue } from "#dms-core/app/utils/own-value";
import {
  formErrorsInjectionKey,
  formLoadingInjectionKey,
} from "@nuxt/ui/composables/useFormField";
import { isObject, isString } from "#dms-core/app/utils/type-check";
import type { FormField } from "../../composables/form/types";
import { resolveDmsComponent } from "../../composables/resolveDmsComponent";
import { resolveDataComponent } from "../../build/utils/dataComponent";
import { escapeRegExp } from "../../build/composables/form/formEntryContext";
import type { validateFormState } from "../../build/composables/form/formValidation";
import DmsFormErrorText from "../../build/components/form/FormErrorText.vue";
import { useDeclaredFieldProps } from "../../build/composables/form/fieldComponentProps";

type FormValues = Parameters<typeof validateFormState>[1];

interface LocalizedFieldProps {
  field: FormField;
  /** Shows the values without letting them change, as `field.disabled` does. */
  disabled?: boolean;
  initialValues?: FormValues;
  loading: boolean;
  componentId: string;
  pageId: string;
}

const props = defineProps<LocalizedFieldProps>();

/** The value of each language, by its code: a text, or what the control holds. */
type LocaleValues = Record<string, FormValues[string]>;

const fieldValue = defineModel<LocaleValues | undefined>();

const { locale, locales } = useI18n();
const { processI18n } = useTranslation();

const isExpanded = ref(false);

const EMPTY_TEXT = "";
const isTextOrNone = (value: FormValues[string]): boolean =>
  value === undefined || value === null || isString(value);

/** A text in every language, blank where it has none; other values as they are. */
function withAllLocales(current: LocaleValues) {
  const codes = locales.value.map((lang) => lang.code);
  if (!Object.values(current).every(isTextOrNone)) return current;
  if (codes.every((code) => isString(ownValue(current, code)))) return current;
  const blanks = codes
    .filter((code) => !isString(ownValue(current, code)))
    .map((code) => [code, EMPTY_TEXT]);
  return { ...current, ...Object.fromEntries(blanks) };
}

watch(
  fieldValue,
  (value) => {
    const current = value && isObject(value) ? value : {};
    const filled = withAllLocales(current);
    if (filled !== value) fieldValue.value = filled;
  },
  { immediate: true },
);

const localeValues = computed<LocaleValues>(() =>
  fieldValue.value && isObject(fieldValue.value) ? fieldValue.value : {},
);

function setLocaleValue(code: string, value: FormValues[string]): void {
  const current = fieldValue.value;
  if (current && isObject(current)) {
    current[code] = value;
    return;
  }
  fieldValue.value = { ...withAllLocales({}), [code]: value };
}

const toggleTranslations = () => {
  isExpanded.value = !isExpanded.value;
};

const isDisabled = computed(() => props.disabled || !!props.field.disabled);
const isSubmitting = inject(formLoadingInjectionKey, null);
const isLocked = computed(() => isDisabled.value || !!isSubmitting?.value);
const showDisplay = computed(() => isDisabled.value && !!props.field.type);

const component = computed(() =>
  resolveDataComponent(props.field.component, resolveDmsComponent),
);
const rendered = computed(() => (showDisplay.value ? null : component.value));

const otherLocales = computed(() =>
  locales.value.filter((lang) => lang.code !== locale.value),
);
const mainErrorPattern = computed(
  () =>
    new RegExp(
      `^${escapeRegExp(props.field.id)}(\\.${escapeRegExp(locale.value)})?$`,
    ),
);

const formErrors = inject(formErrorsInjectionKey, null);

const hasMainError = computed(
  () =>
    !!formErrors?.value.some((error) =>
      mainErrorPattern.value.test(error.name ?? ""),
    ),
);
watch(
  () => formErrors?.value ?? [],
  (errors) => {
    const isTranslationInvalid = otherLocales.value.some((lang) =>
      errors.some((error) => error.name === `${props.field.id}.${lang.code}`),
    );
    if (isTranslationInvalid) isExpanded.value = true;
  },
);

const { isReady, offer } = await useDeclaredFieldProps(rendered);
const shared = computed(() => ({
  loading: props.loading,
  componentId: props.componentId,
  pageId: props.pageId,
}));
const mainOffered = computed(() => {
  const initial = props.initialValues
    ? ownValue(props.initialValues, props.field.id)
    : undefined;
  return offer({
    ...shared.value,
    initialValue:
      isObject(initial) && initial !== null
        ? ownValue(initial, locale.value)
        : undefined,
  });
});
const translationOffered = computed(() => offer(shared.value));
</script>

<template>
  <div class="w-full space-y-2">
    <!-- The error sits right under the control, above the toggle. -->
    <div class="relative">
      <UFormField
        :name="field.id"
        :error-pattern="mainErrorPattern"
        :data-field="field.id"
        :help="field.hint ? processI18n(field.hint) : undefined"
      >
        <DmsDisplayValue
          v-if="showDisplay"
          :model-value="localeValues[locale]"
          :type="field.type"
          :loading
          class="w-full"
          v-bind="field.component.options || {}"
        />
        <Component
          :is="component"
          v-else-if="component && isReady"
          :id="field.id"
          :model-value="localeValues[locale] ?? EMPTY_TEXT"
          :disabled="isLocked"
          class="w-full"
          :class="{ 'opacity-75': isDisabled }"
          v-bind="{ ...mainOffered, ...field.component.options }"
          @update:model-value="setLocaleValue(locale, $event)"
        />
        <template v-if="hasMainError" #error="{ error }">
          <DmsFormErrorText :error />
        </template>
      </UFormField>
      <div class="mt-1 flex justify-end">
        <UButton
          :label="$t('dms.form.localized.toggle_translations')"
          :trailing-icon="
            isExpanded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'
          "
          size="xs"
          color="neutral"
          variant="ghost"
          @click="toggleTranslations"
        />
      </div>
    </div>

    <UCollapsible v-model:open="isExpanded" :ui="{ content: 'p-0.5' }">
      <template #content>
        <UCard :ui="{ body: 'sm:p-4' }">
          <div class="space-y-4">
            <div
              v-for="lang in otherLocales"
              :key="lang.code"
              class="flex items-start gap-3"
            >
              <div class="flex min-w-35 items-center gap-2 pt-2">
                <span class="text-default text-sm font-medium">
                  {{ lang.name }}
                </span>
              </div>

              <div class="flex-1">
                <UFormField
                  :name="`${field.id}.${lang.code}`"
                  :data-field="`${field.id}.${lang.code}`"
                >
                  <DmsDisplayValue
                    v-if="showDisplay"
                    :model-value="localeValues[lang.code]"
                    :type="field.type"
                    :loading
                    class="w-full"
                    v-bind="field.component.options || {}"
                  />
                  <Component
                    :is="component"
                    v-else-if="component && isReady"
                    :id="`${field.id}_${lang.code}`"
                    :model-value="localeValues[lang.code] ?? EMPTY_TEXT"
                    :disabled="isLocked"
                    class="w-full"
                    :class="{ 'opacity-75': isDisabled }"
                    v-bind="{
                      ...translationOffered,
                      ...field.component.options,
                    }"
                    @update:model-value="setLocaleValue(lang.code, $event)"
                  />
                  <template #error="{ error }">
                    <DmsFormErrorText :error />
                  </template>
                </UFormField>
              </div>
            </div>
          </div>
        </UCard>
      </template>
    </UCollapsible>
  </div>
</template>
