import { onScopeDispose } from "vue";
import type {
  FormProps,
  FormFetchResponse,
  FormSubmitResponse,
} from "../../../composables/form/types";
import { FormEvents } from "../../../composables/form/types/events";
import type { FormData } from "../../../composables/form/types/value";
import type { FormFieldOrGroup } from "../../../composables/form/types/field";
import { isFieldGroup } from "../../../composables/form/types/field";
import { processFieldI18n } from "../../utils/fieldOptionsI18n";
import { orderFormEntries } from "./formEntryOrder";
import {
  type ReplaceUrlVariablesContext,
  resolveUrlVariables,
} from "../../utils/urlVariables";
import { apiErrorStatus } from "#dms-core/app/composables/useFieldErrors";
import { HTTP_NOT_FOUND } from "#dms-core/app/utils/http-status";
import { sameFormValue } from "../unsaved-changes/formValue";
import { isStringSet } from "./stringSet";
import {
  type FieldValueComparer,
  buildValidationSchema,
  cloneRecordValues,
  createBaseValidationSchema,
  createFieldValueComparer,
  flattenFields,
  processBeforeStateMappers,
  resolveSubmitDefaults,
  watchFieldChanges,
  withConditionFields,
} from "./useFormModel";

function stringSetOf(value: Parameters<typeof isStringSet>[0]) {
  return isStringSet(value) ? value : undefined;
}

function createFormState(props: FormProps) {
  const toast = useToast();
  const { $authFetch } = useAuthFetch();
  const { getDataType } = useDataTypes();
  const isSameFieldValue = createFieldValueComparer(getDataType);
  const { processI18n, processApiMessage } = useTranslation();
  const route = useDmsRoute();

  const { sendComponentEvent } = useComponentEvent(props.componentId);

  const { execute: executeSubmit } = useEventedAction<FormSubmitResponse>({
    componentId: props.componentId,
    events: {
      start: FormEvents.SUBMIT,
      success: FormEvents.SUBMIT_SUCCESS,
      error: FormEvents.SUBMIT_ERROR,
    },
  });

  const loading = ref(false);
  const { state } = useWatch(props.watchActions || [], props.componentId, {
    disabledFields: new Set<string>(),
    hiddenFields: new Set<string>(),
    requiredFields: new Set<string>(),
  });
  const initialValues = ref<FormData>({});
  const submitSucceeded = ref(false);

  const allFields = computed(() => flattenFields(props.fields ?? []));

  const isStartingValue = (
    fieldId: string,
    value: Parameters<FieldValueComparer>[1],
  ): boolean => {
    const field = allFields.value.find((entry) => entry.id === fieldId);
    const initial = Object.hasOwn(initialValues.value, fieldId)
      ? initialValues.value[fieldId]
      : undefined;
    return field
      ? isSameFieldValue(field, value, initial)
      : sameFormValue(value, initial);
  };

  watchFieldChanges(
    state,
    props.componentId,
    sendComponentEvent,
    isStartingValue,
  );

  const lifecycle = { isApplyingSavedRecord: false, isDisposed: false };
  onScopeDispose(() => {
    lifecycle.isDisposed = true;
  });
  watch(
    () => state.value,
    () => {
      if (lifecycle.isApplyingSavedRecord) return;
      if (submitSucceeded.value) submitSucceeded.value = false;
    },
    { deep: true },
  );

  const inactiveFields = computed(() =>
    withConditionFields(allFields.value, state.value, {
      disabled: stringSetOf(state.value.disabledFields),
      hidden: stringSetOf(state.value.hiddenFields),
    }),
  );
  const disabledFields = computed(() => inactiveFields.value.disabled);
  const hiddenFields = computed(() => inactiveFields.value.hidden);
  const requiredFields = computed(() =>
    stringSetOf(state.value.requiredFields),
  );

  return {
    props,
    toast,
    $authFetch,
    getDataType,
    isSameFieldValue,
    processI18n,
    processApiMessage,
    route,
    sendComponentEvent,
    executeSubmit,
    loading,
    state,
    initialValues,
    submitSucceeded,
    allFields,
    lifecycle,
    disabledFields,
    hiddenFields,
    requiredFields,
  };
}

/** @internal */
export function createFormFields(props: FormProps) {
  const context = createFormState(props);
  const presenter = useApiErrorPresenter();
  const {
    $authFetch,
    getDataType,
    processI18n,
    route,
    initialValues,
    disabledFields,
    hiddenFields,
    requiredFields,
  } = context;

  const fields = computed<FormFieldOrGroup[]>(() =>
    orderFormEntries(props.fields ?? []).map((item) => {
      if (isFieldGroup(item)) {
        return {
          ...item,
          fields: item.fields.map((f) => processFieldI18n(f, processI18n)),
        };
      }
      return processFieldI18n(item, processI18n);
    }),
  );

  const buildUrlContext = (
    response?: ReplaceUrlVariablesContext["response"],
  ): ReplaceUrlVariablesContext => ({
    routeParams: props.routeParams,
    routeQuery: route.query,
    response,
  });
  const effectiveSubmitDefaults = computed(() =>
    resolveSubmitDefaults(props.submitDefaults, buildUrlContext()),
  );
  const resolvedFetchUrl = computed(() =>
    resolveUrlVariables(props.fetchUrl, buildUrlContext()),
  );
  const isRecordUpdate = computed(
    () => !!resolvedFetchUrl.value && props.submitUrlMethod !== HttpMethod.post,
  );
  const createsRecord = props.kind === "create";

  const readRecord = async () => {
    if (!props.fetchUrl) return undefined;
    const processedUrl = resolveUrlVariables(props.fetchUrl, buildUrlContext());
    if (processedUrl === undefined) return undefined;
    const fetchedData = await $authFetch<FormFetchResponse>(processedUrl, {
      method: props.fetchUrlMethod || "GET",
      headers: { [CONTENT_LANGUAGE_HEADER]: "*" },
    });
    return {
      initial: cloneRecordValues(fetchedData),
      values: processBeforeStateMappers(
        fetchedData,
        props.fields ?? [],
        getDataType,
      ),
    };
  };

  const loadRecord = async () => {
    const record = await readRecord();
    if (!record) return undefined;
    initialValues.value = { ...initialValues.value, ...record.initial };
    return record.values;
  };

  const withFetchErrorToast = async <T>(read: () => Promise<T>) => {
    try {
      return await read();
    } catch (error) {
      if (!import.meta.env.SSR && apiErrorStatus(error) !== HTTP_NOT_FOUND)
        showFetchErrorToast(error);
      throw error;
    }
  };

  const fetchData = () => withFetchErrorToast(loadRecord);

  const fetchRecord = () => withFetchErrorToast(readRecord);

  const showFetchErrorToast = (error: Parameters<typeof apiErrorStatus>[0]) => {
    presenter.presentError(error, {
      fallbackKey: "dms.form.fetch_error_unknown",
    });
  };

  const baseSchema = createBaseValidationSchema(props.schema);
  const validationSchema = computed(() =>
    buildValidationSchema(
      baseSchema,
      disabledFields.value,
      hiddenFields.value,
      requiredFields.value,
    ),
  );

  return {
    ...context,
    fields,
    buildUrlContext,
    effectiveSubmitDefaults,
    resolvedFetchUrl,
    isRecordUpdate,
    createsRecord,
    loadRecord,
    fetchData,
    fetchRecord,
    validationSchema,
  };
}
