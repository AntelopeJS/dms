import { ownValue } from "#dms-core/app/utils/own-value";
import { computed, provide, reactive, toValue, watch } from "vue";
import type { z } from "zod";
import { isObject } from "#dms-core/app/utils/type-check";
import {
  formIssueMessage,
  REQUIRED_MESSAGE,
} from "#dms-core/app/composables/useFormValidation";
import type { useTranslation } from "#dms-core/app/composables/translation/useTranslation";
import {
  isAcceptanceField,
  type useForm,
} from "../../../composables/form/useForm";
import type { FormField } from "../../../composables/form/types/field";
import { validateFormState } from "./formValidation";
import { FORM_CONTROL_ERRORS_KEY } from "./formControlErrors";
import { fieldErrorPattern } from "./formEntryContext";
import type { KeptServerError } from "./serverFieldErrors";

interface FormValidationSource extends Pick<
  ReturnType<typeof useForm>,
  "validationSchema" | "allFields" | "disabledFields" | "hiddenFields" | "state"
> {
  isFieldRequired: (field: FormField) => boolean;
  processApiMessage: ReturnType<typeof useTranslation>["processApiMessage"];
  locale: () => string;
  locales: () => readonly { code: string }[];
  serverErrors: Map<string, KeptServerError>;
  clearError: (name: string) => void;
  validateControl: (fieldId: string) => void;
  revalidateChangedField: (field: FormField) => void;
}

/** Form.vue's localized schema and validation for controls with custom events. */
export function formComponentValidation(source: FormValidationSource) {
  const issueErrorMap: z.core.$ZodErrorMap = (issue) => ({
    message: source.processApiMessage(formIssueMessage(issue, issue.input)),
  });
  const isInactive = ({ id }: FormField): boolean =>
    source.disabledFields.value.has(id) || source.hiddenFields.value.has(id);
  const localizedSchema = computed(() => {
    const schema = source.validationSchema.value;
    const validationFields = toValue(source.allFields).map((field) => ({
      id: field.id,
      type: field.type,
      localized: field.localized,
      fallbackLocale: isInactive(field) ? undefined : field.fallbackLocale,
      required: source.isFieldRequired(field),
      acceptance: isAcceptanceField(field),
    }));
    return {
      "~standard": {
        version: 1 as const,
        vendor: "dms",
        validate: (value: Parameters<typeof validateFormState>[1][string]) =>
          validateFormState(
            schema,
            isObject(value) && value !== null ? value : {},
            {
              fields: validationFields,
              requiredMessage: source.processApiMessage(REQUIRED_MESSAGE),
              locale: source.locale(),
              parseParams: { error: issueErrorMap },
              controlErrors: shownControlErrors(),
            },
          ),
      },
    };
  });
  const controlErrors = reactive(new Map<string, string>());
  function shownControlErrors(): Map<string, string> {
    const inactive = toValue(source.allFields)
      .filter(isInactive)
      .map(({ id }) => fieldErrorPattern(id));
    return new Map(
      [...controlErrors].filter(
        ([name]) => !inactive.some((pattern) => pattern.test(name)),
      ),
    );
  }
  provide(FORM_CONTROL_ERRORS_KEY, {
    report(fieldId, message) {
      if (message)
        controlErrors.set(fieldId, source.processApiMessage(message));
      else controlErrors.delete(fieldId);
      source.validateControl(fieldId);
    },
  });
  const fieldValueSnapshots = new Map<string, string>();
  watch(
    source.state,
    (current) => {
      for (const field of toValue(source.allFields)) {
        const snapshot = JSON.stringify(ownValue(current, field.id)) ?? "";
        const previous = fieldValueSnapshots.get(field.id);
        fieldValueSnapshots.set(field.id, snapshot);
        if (previous === undefined || previous === snapshot) continue;
        source.revalidateChangedField(field);
      }
    },
    { deep: true, immediate: true },
  );
  function errorNames(field: FormField): string[] {
    if (!field.localized) return [field.id];
    return [
      field.id,
      ...source.locales().map((lang) => `${field.id}.${lang.code}`),
    ];
  }
  function clearServerErrors(): void {
    for (const name of source.serverErrors.keys()) source.clearError(name);
    source.serverErrors.clear();
  }
  return { localizedSchema, errorNames, clearServerErrors };
}

/** Clears validation when a field becomes disabled or hidden. */
export function watchFormComponentFieldFlags(
  fields: ReturnType<typeof useForm>["disabledFields"],
  target: () => { clear: (names: RegExp) => void } | null | undefined,
): void {
  watch(fields, (next, previous) => {
    const current = target();
    if (!next || !current) return;
    for (const fieldId of next) {
      if (!previous?.has(fieldId)) current.clear(fieldErrorPattern(fieldId));
    }
  });
}
