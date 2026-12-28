<script setup lang="ts">
import { ownValue } from "#dms-core/app/utils/own-value";
import type { ComponentPublicInstance, UnwrapRef } from "vue";
import type { Form, FormSchema } from "@nuxt/ui";
import { pageLink } from "../../composables/page/pageUrlValues";
import type { FormProps } from "../../../composables/form/types/props";
import type { FormField } from "../../../composables/form/types/field";
import {
  cloneFormValue,
  fieldValuesOfSubmitDefaults,
  formShowsActions,
  isFieldMarkedRequired,
} from "../../../composables/form/useForm";
import { formIsEmpty } from "../../composables/form/useFormModel";
import {
  FORM_VALIDATOR_KEY,
  type FormValidator,
} from "../../../composables/form/types/validation";
import { FORM_FIELD_LOADING_KEY } from "../../../composables/form/types/field-loading";
import { FORM_FIELD_SAVED_KEY } from "../../../composables/form/types/field-saved";
import {
  FORM_HANDLE_KEY,
  linkedFieldId,
} from "../../composables/form/enclosingForm";
import { FORM_CONTENT_LANGUAGE_KEY } from "../../../composables/form/types/content-language";
import { DMS_SECTION_SURFACE_KEY } from "../../components/section/context";
import { DMS_CONTAINER_KEY } from "../../composables/containers/context";
import { useFormDirty } from "../../../composables/unsaved-changes/useFormDirty";
import { useUnsavedChanges } from "../../../composables/unsaved-changes/useUnsavedChanges";
import { formSaveMode } from "../../composables/form/formFooter";
import { usePageRecordLabel } from "#dms-core/app/composables/page/usePageRecordLabel";
import { formatRecordLabel } from "../../composables/table-view/utils/formTexts";
import {
  FORM_ENTRY_CONTEXT_KEY,
  fieldErrorPattern,
} from "../../composables/form/formEntryContext";
import {
  CONTAINER_LAYOUT_CLASSES,
  FORM_LAYOUT_CLASSES,
  FORM_SURFACE_CLASSES,
  type FormSurface,
  SECTION_LAYOUT_CLASSES,
} from "../../composables/form/formLayout";
import { formComponentFocus } from "../../composables/form/formComponentFocus";
import {
  formComponentErrors,
  watchFormComponentServerErrors,
} from "../../composables/form/formComponentErrors";
import { formComponentCancel } from "../../composables/form/formComponentCancel";
import { formComponentRealtime } from "../../composables/form/formComponentRealtime";
import { formComponentSections } from "../../composables/form/formComponentSections";
import {
  formComponentValidation,
  watchFormComponentFieldFlags,
} from "../../composables/form/formComponentValidation";
import { useInstantForm } from "../../composables/form/useInstantForm";
import { fieldSavedMarker } from "../../composables/form/fieldSaved";
import { useInstantSaveHeader } from "#dms-ui/app/composables/layout/useInstantSaveHeader";
import DmsFormEntries from "./FormEntries.vue";
import DmsFormErrorSummary from "./FormErrorSummary.vue";
import DmsFormLoadError from "./FormLoadError.vue";
import {
  type FormRecordLoad,
  missingRecordFailure,
  trackFormRecordLoad,
} from "../../composables/form/formRecordLoad";
import DmsFormSections from "./FormSections.vue";
import { isHiddenOnCreate } from "../../composables/form/createFormFields";
import { DMS_CARD } from "../../atoms/card";
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";

const props = defineProps<FormProps>();
const form = useTemplateRef<
  ComponentPublicInstance & UnwrapRef<Form<FormSchema>>
>("form");

const inFormContainer = inject("dmsFormContainer", false);

const inSection =
  !inFormContainer && inject(DMS_SECTION_SURFACE_KEY, () => false)();

const hasSections = !!props.sections?.length;
const isEmpty = formIsEmpty(props);
const FormWrapper =
  inFormContainer || inSection || hasSections
    ? "div"
    : resolveComponent("DmsCardPanel");

const { processI18n, processApiMessage } = useTranslation();

const { focusField, revealField } = formComponentFocus({
  element: () => form.value?.$el,
  loading: () => form.value?.loading,
  fieldIds: () => allFieldIds.value,
});

const { serverErrors, showsErrorSummary, showFieldErrors, onValidationError } =
  formComponentErrors({
    target: () => form.value,
    isInstant: () => isInstant,
    state: () => state.value,
    focusField,
  });

const {
  loading,
  state,
  initialValues,
  isSameFieldValue,
  validationSchema,
  onSubmit: handleSubmit,
  submitChanges,
  reportSubmitError,
  reset,
  fetchData,
  fetchRecord,
  fields,
  allFields,
  disabledFields,
  hiddenFields,
  requiredFields,
  submitSucceeded,
  resolvedFetchUrl,
  createsRecord,
  effectiveSubmitDefaults,
} = useForm(props, { showFieldErrors, onSaved: markFormClean });

const validateServerErrors = watchFormComponentServerErrors({
  state,
  serverErrors,
  target: () => form.value,
});

const allFieldIds = computed(() => toValue(allFields).map((field) => field.id));

const showActions = computed(() => formShowsActions(props, toValue(allFields)));
const saveMode = formSaveMode(props.saveMode, props.kind);

const isInstant = saveMode === "instant";

const { localizedSchema, errorNames, clearServerErrors } =
  formComponentValidation({
    validationSchema,
    allFields,
    disabledFields,
    hiddenFields,
    state,
    isFieldRequired,
    processApiMessage,
    locale: () => locale.value,
    locales: () => locales.value,
    serverErrors,
    clearError: (name) => form.value?.clear(fieldErrorPattern(name)),
    validateControl(fieldId) {
      void form.value?.validate({ name: fieldId, silent: true });
    },
    revalidateChangedField(field) {
      if (!form.value || serverErrors.has(field.id)) return;
      const shown = form.value
        .getErrors(fieldErrorPattern(field.id))
        .flatMap(({ name }: { name?: string }) => (name ? [name] : []));
      if (!shown.length) return;
      void form.value.validate({ name: shown, silent: true });
    },
  });

const { t, locale, locales } = useI18n();

const DEFAULT_SUBMIT_LABEL = createsRecord
  ? "dms.button.create"
  : "dms.button.save_changes";
const submitButtonLabel = computed(() =>
  props.submitLabel ? processI18n(props.submitLabel) : t(DEFAULT_SUBMIT_LABEL),
);

watchFormComponentFieldFlags(disabledFields, () => form.value);
watchFormComponentFieldFlags(hiddenFields, () => form.value);

const container = inject(DMS_CONTAINER_KEY, undefined);
const containerId = props.containerId ?? container?.id;

/** The value of every field, by id: what "unsaved changes" compares. */
function fieldValues(): typeof state.value {
  return Object.fromEntries(
    toValue(allFields).map((field) => [
      field.id,
      ownValue(state.value, field.id),
    ]),
  );
}

const formDirty = useFormDirty(fieldValues);

let isTouched = false;
watch(
  fieldValues,
  () => {
    if (!isTouched) formDirty.markClean();
  },
  { deep: true },
);
const TOUCH_EVENTS = ["pointerdown", "keydown", "input", "paste", "drop"];
function markTouched(): void {
  isTouched = true;
}
onMounted(() => {
  const element = form.value?.$el;
  for (const type of TOUCH_EVENTS) {
    element?.addEventListener?.(type, markTouched, { capture: true });
  }
});

/**
 * The current values become the saved ones: nothing left unsaved. With
 * `saved`, those are the saved ones, and what differs from them is unsaved.
 */
function markFormClean(saved?: typeof state.value): void {
  isTouched = !!saved;
  showsErrorSummary.value = false;
  clearServerErrors();
  formDirty.markClean(saved);
  instantSave?.start();
}

/** Discard: every field back to the value it opened with. */
function discardChanges(): void {
  reset(form.value);
  markFormClean();
}

const changedFields = computed(() =>
  toValue(allFields).filter(
    (field) =>
      !isSameFieldValue(
        field,
        ownValue(state.value, field.id),
        ownValue(formDirty.baseline.value, field.id),
      ),
  ),
);

const canSave = showActions;
const isDirty = computed(
  () => canSave.value && !isInstant && changedFields.value.length > 0,
);

useUnsavedChanges({ dirty: isDirty, containerId, element: form });

const isActionForm = props.kind === "action";

const { canCancel, cancelForm } = formComponentCancel({
  inFormContainer,
  container,
  backTo: () => props.backTo,
  isDirty: () => isDirty.value,
  discardChanges,
  back: () => router.back(),
  navigate: () => {
    if (props.backTo) void router.push(pageLink(props.backTo));
  },
});
const usesSaveBar = saveMode === "bar" && !inFormContainer && !isActionForm;

/** Validates one field alone: whether it holds no error. */
async function isFieldValid(field: FormField): Promise<boolean> {
  await form.value?.validate({ name: errorNames(field), silent: true });
  return !form.value?.getErrors(fieldErrorPattern(field.id)).length;
}

const instantSave = isInstant
  ? useInstantForm({
      state,
      fields: allFields,
      isTouched: () => isTouched,
      isFieldValid,
      submit: async (changes) => {
        await submitChanges(changes);
        formDirty.markClean({ ...formDirty.baseline.value, ...changes });
      },
      onRefused: reportSubmitError,
    })
  : undefined;

if (instantSave && !inFormContainer && !container) {
  useInstantSaveHeader(() => instantSave.state.value);
}
const hasChangeableFields = computed(() =>
  toValue(allFields).some(
    (field) => !isFieldDisabled(field) && !isFieldHidden(field),
  ),
);

const router = useDmsRouter();
const route = useDmsRoute();

const validators = new Set<FormValidator>();

function registerValidator(validator: FormValidator): () => void {
  validators.add(validator);
  return () => validators.delete(validator);
}

function runValidators(): boolean {
  for (const validator of validators) {
    if (!validator()) return false;
  }
  return true;
}

const fieldLoadingStates = ref<Map<string, boolean>>(new Map());

function setFieldLoading(id: string, isLoading: boolean): void {
  if (isLoading) {
    fieldLoadingStates.value.set(id, true);
  } else {
    fieldLoadingStates.value.delete(id);
  }
}

const isAnyFieldLoading = computed(() => fieldLoadingStates.value.size > 0);

function onSubmit(event: Parameters<typeof handleSubmit>[0]) {
  if (loadFailure.value || !runValidators()) return;
  return handleSubmit(event);
}

provide(FORM_VALIDATOR_KEY, registerValidator);
provide(FORM_HANDLE_KEY, {
  submit: async () => {
    await form.value?.submit();
  },
  registerValidator,
  revealField,
});
provide(FORM_FIELD_LOADING_KEY, setFieldLoading);
provide(
  FORM_FIELD_SAVED_KEY,
  fieldSavedMarker({
    hasField: (id) => toValue(allFields).some((field) => field.id === id),
    initialValues,
    dirty: formDirty,
    instantSave,
  }),
);
provide(FORM_CONTENT_LANGUAGE_KEY, "*");

allFields.value.forEach((field) => {
  if (field.defaultValue === undefined) return;
  state.value[field.id] = cloneFormValue(field.defaultValue);
  initialValues.value[field.id] =
    cloneFormValue(field.defaultValue) ?? field.defaultValue;
});

for (const [id, value] of Object.entries(
  fieldValuesOfSubmitDefaults(allFields.value, effectiveSubmitDefaults.value),
)) {
  state.value[id] = cloneFormValue(value);
  initialValues.value[id] = cloneFormValue(value) ?? value;
}

let recordLoad: FormRecordLoad | undefined;
if (props.fetchUrl) {
  const formLoad = await useDmsAsyncData(
    `form-${props.componentId}-${props.pageId}-${resolvedFetchUrl.value ?? ""}`,
    async () => ({ ...(await fetchRecord()) }),
  );

  watch(
    () => container?.isOpen?.value,
    (isOpen) => {
      if (isOpen !== false || !submitSucceeded.value) return;
      submitSucceeded.value = false;
      formLoad.clear();
    },
    { flush: "sync" },
  );

  recordLoad = trackFormRecordLoad(
    formLoad,
    (payload) => {
      if (payload.values && Object.keys(payload.values).length > 0) {
        Object.assign(state.value, payload.values);
      }
      if (payload.initial) {
        initialValues.value = { ...initialValues.value, ...payload.initial };
      }
    },
    {
      isEditing: () => changedFields.value.length > 0,
      onReloaded: markFormClean,
    },
  );
}

const loadFailure = computed(
  () =>
    recordLoad?.failure.value ??
    missingRecordFailure({
      requiresRecord: props.requiresRecord,
      fetchUrl: props.fetchUrl,
      resolvedFetchUrl: resolvedFetchUrl.value,
    }),
);
const isRetryingLoad = computed(() => recordLoad?.retrying.value ?? false);

/** Load the record again after a failure; it is what the form starts from. */
async function retryRecordLoad(): Promise<void> {
  await recordLoad?.retry();
  if (!recordLoad?.failure.value) markFormClean();
}

markFormClean();

if (props.labelKey && !inFormContainer) {
  const { setLabel } = usePageRecordLabel();
  const labelKey = props.labelKey;
  onMounted(() => {
    setLabel(
      route.path,
      formatRecordLabel(initialValues.value[labelKey], locale.value),
    );
  });
}

if (!inFormContainer && !container) {
  const followFieldAnchor = () => {
    const fieldId = linkedFieldId(window.location.hash, allFieldIds.value);
    if (fieldId) void revealField(fieldId);
  };
  onMounted(() => {
    followFieldAnchor();
    window.addEventListener("hashchange", followFieldAnchor);
  });
  onBeforeUnmount(() =>
    window.removeEventListener("hashchange", followFieldAnchor),
  );
}

const isHorizontal = props.fieldsOrientation !== "vertical";
const surface: FormSurface = inFormContainer
  ? "container"
  : hasSections
    ? "sections"
    : inSection
      ? "section"
      : "card";
const surfaceClasses = FORM_SURFACE_CLASSES[surface];
const footClass =
  surface === "sections"
    ? atomTheme("card", DMS_CARD)().root({ class: surfaceClasses.foot })
    : surfaceClasses.foot;
const footMarker =
  surface === "sections" ? atomMarker({ card: "default" }) : {};

const wrapperProps =
  FormWrapper === "div" ? {} : { padded: false, class: "overflow-clip" };

/** Row classes: a section card's, or the form's own orientation's. */
function layoutClasses(inSectionCard: boolean) {
  if ((inSectionCard || inSection) && isHorizontal) {
    return SECTION_LAYOUT_CLASSES;
  }
  const orientation = isHorizontal ? "horizontal" : "vertical";
  return inFormContainer
    ? CONTAINER_LAYOUT_CLASSES[orientation]
    : FORM_LAYOUT_CLASSES[orientation];
}

function isFieldDisabled(field: FormField): boolean {
  if (field.disabled || field.readonly) return true;
  return disabledFields.value?.has(field.id) ?? false;
}

function isFieldHidden(field: FormField): boolean {
  if (hiddenFields.value?.has(field.id)) return true;
  return (
    createsRecord && isHiddenOnCreate(field, ownValue(state.value, field.id))
  );
}

function isFieldRequired(field: FormField): boolean {
  return isFieldMarkedRequired(
    field,
    disabledFields.value,
    hiddenFields.value,
    requiredFields.value,
  );
}

const hasRequiredFields = computed(() =>
  toValue(allFields).some(isFieldRequired),
);

provide(FORM_ENTRY_CONTEXT_KEY, {
  state,
  initialValues,
  loading,
  componentId: props.componentId,
  pageId: props.pageId,
  routeParams: props.routeParams,
  layoutClasses,
  isFieldHidden,
  isFieldDisabled,
  isFieldRequired,
  isReadOnly: computed(() => !hasChangeableFields.value),

  showsChanges: !isInstant && !isActionForm && !createsRecord,
  isFieldChanged: (fieldId) => changedFieldIds.value.has(fieldId),
  baselineValue: (fieldId) => formDirty.baseline.value[fieldId],
  fieldSaveState: (fieldId) => instantSave?.states[fieldId] ?? "idle",
  retrySave: () => instantSave?.retry(),
});

const {
  sectionsLayout,
  sectionNav,
  changedFieldIds,
  sectionStates,
  errorSummaryItems,
  changedFieldLabels,
} = formComponentSections({
  props,
  hasSections,
  fields,
  allFieldIds,
  errors: () => form.value?.errors ?? [],
  changedFields,
  isInstant,
  showsErrorSummary,
  usesSaveBar,
  processI18n,
});

const formElementId = `dms-form-${props.componentId}`;
const { showConcurrentEditBanner, handleDiscardAndRefresh, handleKeepEditing } =
  formComponentRealtime({
    resolvedFetchUrl,
    state,
    fetchData,
    submitSucceeded,
    discardChanges,
  });
</script>

<template>
  <component :is="FormWrapper" v-if="!isEmpty" v-bind="wrapperProps">
    <!-- novalidate: the form words every error itself, under its field; no
      browser bubble from a native required or type="email" control. -->
    <UForm
      :id="formElementId"
      ref="form"
      novalidate
      :state
      :schema="localizedSchema"
      :validate="validateServerErrors"
      :disabled="allFields.every((field) => field.disabled)"
      @submit="onSubmit"
      @error="onValidationError"
    >
      <header v-if="props.title" :class="surfaceClasses.head">
        <h2 class="text-highlighted text-lg/tight font-semibold tracking-tight">
          {{ processI18n(props.title) }}
        </h2>
        <p v-if="props.description" class="text-muted text-md mt-0.5">
          {{ processI18n(props.description) }}
        </p>
      </header>

      <div v-if="loadFailure" :class="surfaceClasses.body">
        <DmsFormLoadError
          :failure="loadFailure"
          :retrying="isRetryingLoad"
          @retry="retryRecordLoad"
        />
      </div>

      <div v-else :class="surfaceClasses.body">
        <UAlert
          v-if="showConcurrentEditBanner"
          color="warning"
          icon="i-ph-warning"
          :title="$t('dms.realtime.concurrent_edit_banner_title')"
          :description="$t('dms.realtime.concurrent_edit_banner_description')"
          :actions="[
            {
              label: $t('dms.realtime.concurrent_edit_banner_discard'),
              color: 'warning',
              onClick: handleDiscardAndRefresh,
            },
            {
              label: $t('dms.realtime.concurrent_edit_banner_keep'),
              variant: 'outline',
              color: 'neutral',
              onClick: handleKeepEditing,
            },
          ]"
          class="mt-4"
        />

        <DmsFormErrorSummary
          v-if="showsErrorSummary"
          :items="errorSummaryItems"
          :class="hasSections ? 'mb-5' : 'mt-4'"
          @select="focusField"
        />

        <DmsFormSections
          v-if="sectionsLayout"
          :layout="sectionsLayout"
          :nav="sectionNav"
          :states="sectionStates"
          :form-id="formElementId"
        >
          <!-- A page form's state is in the page header's pill; a drawer or
            a modal has no header: the side list says it. -->
          <template
            v-if="instantSave && (inFormContainer || container)"
            #nav-footer
          >
            <DmsSaveStatus
              :state="instantSave.state.value"
              class="px-2.5"
              @retry="instantSave.retry"
            />
          </template>
          <DmsFormRequiredLegend
            v-if="hasRequiredFields"
            :class="surfaceClasses.legend"
          />
        </DmsFormSections>
        <template v-else>
          <DmsFormEntries :entries="fields" />
          <DmsFormRequiredLegend
            v-if="hasRequiredFields"
            :class="surfaceClasses.legend"
          />
        </template>
      </div>

      <!-- One bar for every form (see `saveBarState`): the v2 floating bar
        on a page, the footer band of a card, a drawer or a modal. The
        floating bar overlays the form and takes no space while hidden; the
        band holds its place. Neither moves anything when it shows. -->
      <DmsSaveBar
        v-if="canSave && !isInstant && !loadFailure"
        :variant="usesSaveBar ? 'floating' : 'band'"
        :kind="props.kind"
        :dirty="isDirty"
        :saving="loading || isAnyFieldLoading"
        :changes="changedFieldLabels"
        :form="formElementId"
        :save-label="
          usesSaveBar && !createsRecord ? props.submitLabel : submitButtonLabel
        "
        :cancellable="canCancel"
        :resettable="hasChangeableFields"
        :class="usesSaveBar ? 'mx-3' : footClass"
        v-bind="usesSaveBar ? {} : footMarker"
        @discard="discardChanges"
        @cancel="cancelForm"
      />
    </UForm>
  </component>
</template>
