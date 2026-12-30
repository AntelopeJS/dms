<script setup lang="ts">
import { ownValue } from "#dms-core/app/utils/own-value";
import { resolveDataComponent } from "../../build/utils/dataComponent";
import { isObject } from "../../../../dms-core/app/utils/type-check";
import {
  type Slot,
  nextTick,
  useTemplateRef,
  watch,
  type FunctionalComponent,
} from "vue";
import { DialogDescription, DialogTitle } from "reka-ui";
import DmsFormErrorText from "../../build/components/form/FormErrorText.vue";
import DmsModalEscHint from "../../build/components/modal/ModalEscHint.vue";
import {
  ConfirmActionError,
  type ConfirmColor,
  type ConfirmHandlerResult,
  type ConfirmNotice,
  type ConfirmOptions,
  type ConfirmPartialOutcome,
  ConfirmTextError,
  type ConfirmValues,
} from "../../composables/confirm/types";
import { isConfirmTextMatch } from "../../build/composables/confirm/confirmTextMatch";
import { useStudioAtoms } from "../../build/composables/layout/studioAtoms";
import {
  fieldErrorMessage,
  resolveFieldErrors,
} from "#dms-core/app/composables/useFieldErrors";

interface ConfirmModalSlots {
  /** Extra content under the impact list (a select, a note…). */
  body?: () => ReturnType<Slot>;
}

interface ConfirmModalEmits {
  (e: "close", value: boolean): void;
}

const props = withDefaults(defineProps<ConfirmOptions>(), {
  description: "",
  color: "primary",
  icon: undefined,
  impact: () => [],
  fields: () => [],
});

const emit = defineEmits<ConfirmModalEmits>();
const slots = defineSlots<ConfirmModalSlots>();
const { t } = useI18n();
const { resolveError } = useApiErrorPresenter();
useStudioAtoms();

const BodyRender: FunctionalComponent = () => props.body?.();

const DEFAULT_ICONS: Partial<Record<ConfirmColor, string>> = {
  primary: "i-ph-rocket-launch",
  error: "i-ph-trash",
  warning: "i-ph-archive",
};
const FALLBACK_ICON = "i-ph-question";

const values = ref<ConfirmValues>(
  Object.fromEntries(
    props.fields.map((field) => [field.id, field.defaultValue]),
  ),
);

const fieldErrors = ref<Record<string, string | undefined>>({});
watch(
  values,
  () => {
    fieldErrors.value = {};
  },
  { deep: true },
);

const isEmptyValue = (value: ConfirmValues[string]): boolean =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

/** Flags the required fields left empty. */
function checkRequiredFields(): boolean {
  const missing = props.fields.filter(
    (field) => field.required && isEmptyValue(ownValue(values.value, field.id)),
  );
  fieldErrors.value = Object.fromEntries(
    missing.map((field) => [field.id, t("dms.field_errors.required")]),
  );
  return missing.length === 0;
}

const fieldComponents = computed(
  () =>
    new Map(
      props.fields.map((field) => [
        field.id,
        resolveDataComponent(field.component, resolveDmsComponent),
      ]),
    ),
);

const bodyComponent = computed(() =>
  resolveDataComponent(props.component, resolveDmsComponent),
);

const isOpen = ref(true);
const typedText = ref("");
const isPending = ref(false);
const isSecondaryPending = ref(false);

const notice = ref<ConfirmNotice & { tone: ApiErrorSeverity }>();

const isSettled = ref(false);

const typedError = ref<string>();
const typedInput = useTemplateRef<{ inputRef?: HTMLInputElement }>(
  "typedInput",
);

watch(typedText, () => {
  typedError.value = undefined;
});

const headerIcon = computed(() =>
  props.icon === false
    ? undefined
    : (props.icon ?? DEFAULT_ICONS[props.color] ?? FALLBACK_ICON),
);

const hasRequiredFields = computed(() =>
  props.fields.some((field) => field.required),
);

const hasBody = computed(
  () =>
    props.impact.length > 0 ||
    !!props.body ||
    !!slots.body ||
    props.fields.length > 0 ||
    !!props.component ||
    !!props.confirmText ||
    !!notice.value,
);

const modalUi = computed(() => ({
  content: "sm:max-w-105",
  header: hasBody.value ? "" : "pb-5",
}));

const modalContent = computed(() =>
  props.initialFocus
    ? {
        onOpenAutoFocus: (event: Event) => {
          const button =
            event.target instanceof Element
              ? event.target.querySelector<HTMLElement>(
                  `[data-confirm-action="${props.initialFocus}"]`,
                )
              : null;
          if (!button) return;
          event.preventDefault();
          button.focus();
        },
      }
    : undefined,
);

const isTypedMatch = computed(
  () =>
    !props.confirmText ||
    isConfirmTextMatch(
      typedText.value,
      props.confirmText,
      props.confirmTextCaseInsensitive,
    ),
);

function close(value: boolean) {
  isOpen.value = false;
  emit("close", value);
}

const isPartialOutcome = (
  value: Awaited<ReturnType<NonNullable<ConfirmOptions["onConfirm"]>>>,
): value is ConfirmPartialOutcome =>
  isObject(value) && value !== null && "partial" in value;

function showConfirmationFailure(
  error: Parameters<ApiErrorPresenter["resolveError"]>[0],
) {
  const action = error instanceof ConfirmActionError ? error : undefined;
  const resolved = resolveError(error, {
    fallbackKey: action?.message ?? "dms.action_error.generic",
    params: action?.params,
  });
  notice.value = resolved
    ? { title: resolved.message, tone: resolved.severity }
    : undefined;
}

/**
 * Shows under their field the field errors the server answered with; true
 * when nothing else is left to tell in the alert.
 */
function showFieldErrors(
  error: Parameters<typeof resolveFieldErrors>[0],
): boolean {
  if (props.fields.length === 0) return false;
  const resolved = resolveFieldErrors(error, {
    fields: props.fields.map((field) => field.id),
  });
  if (resolved.fields.length === 0) return false;
  fieldErrors.value = Object.fromEntries(
    resolved.fields.map((entry) => [
      entry.field,
      fieldErrorMessage(entry, resolveError),
    ]),
  );
  return !resolved.hasUnmatched;
}

async function runConfirm(
  action: (values: ConfirmValues) => ConfirmHandlerResult,
) {
  isPending.value = true;
  notice.value = undefined;
  try {
    const result = await action({ ...values.value });
    if (isPartialOutcome(result)) {
      notice.value = { ...result.partial, tone: "warning" };
      isSettled.value = true;
    } else if (result !== false) {
      close(true);
    }
  } catch (error) {
    if (error instanceof ConfirmTextError && props.confirmText) {
      typedError.value = resolveError(error, {
        fallbackKey: "dms.field_errors.invalid",
      })?.message;
    } else if (!showFieldErrors(error)) {
      showConfirmationFailure(error);
    }
  } finally {
    isPending.value = false;
  }

  if (typedError.value) {
    await nextTick();
    typedInput.value?.inputRef?.focus();
  }
}

/** Flags the typed field when it is empty or does not match. */
function checkTypedText(): boolean {
  if (!props.confirmText) return true;
  if (!typedText.value.trim()) {
    typedError.value = t("dms.field_errors.required");
  } else if (!isTypedMatch.value) {
    typedError.value = t("dms.confirm.type_mismatch", {
      text: props.confirmText,
    });
  }
  return !typedError.value;
}

let isValidating = false;

async function handleConfirm() {
  if (props.blocked || isSettled.value || isPending.value || isValidating)
    return;

  const areFieldsValid = checkRequiredFields();
  let isBodyValid = areFieldsValid;
  if (props.validate) {
    isValidating = true;
    try {
      isBodyValid = (await props.validate()) && areFieldsValid;
    } finally {
      isValidating = false;
    }
    if (!isOpen.value) return;
  }
  const isTypedValid = checkTypedText();
  if (!isTypedValid && isBodyValid) typedInput.value?.inputRef?.focus();
  if (!isBodyValid || !isTypedValid) return;
  if (props.onConfirm) return runConfirm(props.onConfirm);
  close(true);
}

async function handleSecondary() {
  const action = props.secondaryAction;
  if (!action || isPending.value || isSecondaryPending.value) return;
  isSecondaryPending.value = true;
  notice.value = undefined;
  try {
    await action.run();
  } catch (error) {
    showConfirmationFailure(error);
  } finally {
    isSecondaryPending.value = false;
  }
}

function handleCancel() {
  if (isPending.value) return;
  close(isSettled.value);
}
</script>

<template>
  <UModal
    v-model:open="isOpen"
    :title="props.title"
    :description="props.description"
    :dismissible="!isPending"
    :ui="modalUi"
    :content="modalContent"
    @update:open="(open: boolean) => !open && handleCancel()"
  >
    <template #header>
      <DmsIconWell v-if="headerIcon" :icon="headerIcon" :tone="props.color" />
      <div class="min-w-0 flex-1">
        <DialogTitle
          class="text-highlighted text-lg leading-tight font-semibold tracking-tight"
        >
          {{ props.title }}
        </DialogTitle>
        <DialogDescription class="text-muted text-md mt-1">
          {{ props.description }}
        </DialogDescription>
      </div>
      <UButton
        icon="i-ph-x"
        color="neutral"
        variant="ghost"
        size="sm"
        square
        :disabled="isPending"
        :aria-label="$t('dms.confirm.close')"
        @click="handleCancel"
      />
    </template>

    <template v-if="hasBody" #body>
      <div class="flex flex-col gap-3.5" :class="headerIcon && 'sm:ps-12'">
        <ul
          v-if="impact.length"
          class="border-default divide-default divide-y-thin border-thin overflow-hidden rounded-md bg-(--dms-bg-muted)"
        >
          <li
            v-for="(entry, index) in impact"
            :key="index"
            class="text-md flex items-center gap-2.5 px-3 py-2"
          >
            <UIcon
              :name="entry.icon"
              class="text-dimmed size-4 shrink-0"
              :aria-hidden="true"
            />
            <span class="text-default">{{ entry.label }}</span>
            <span
              v-if="entry.count !== undefined"
              class="text-highlighted font-label ms-auto text-xs font-semibold"
            >
              {{ entry.count }}
            </span>
          </li>
        </ul>

        <UFormField
          v-for="field in props.fields"
          :key="field.id"
          :label="field.label"
          :description="field.description"
          :required="field.required"
          :error="fieldErrors[field.id]"
          :data-confirm-field="field.id"
        >
          <component
            :is="fieldComponents.get(field.id)"
            :id="`confirm-field-${field.id}`"
            v-model="values[field.id]"
            v-bind="field.component.options ?? {}"
            :disabled="field.disabled || isPending"
            class="w-full"
          />
          <template #error="{ error }">
            <DmsFormErrorText :error="error" />
          </template>
        </UFormField>
        <DmsFormRequiredLegend v-if="hasRequiredFields" />

        <component
          :is="bodyComponent"
          v-if="bodyComponent"
          v-model:values="values"
          v-bind="props.component?.options ?? {}"
        />

        <BodyRender v-if="props.body" />
        <slot name="body" />

        <UFormField v-if="confirmText" :error="typedError">
          <template #label>
            <i18n-t keypath="dms.confirm.type_to_confirm" tag="span">
              <template #text>
                <span class="text-highlighted font-label font-semibold">
                  {{ confirmText }}
                </span>
              </template>
            </i18n-t>
          </template>
          <UInput
            ref="typedInput"
            v-model="typedText"
            class="font-label w-full"
            autocomplete="off"
            :disabled="isPending"
            :trailing-icon="isTypedMatch ? 'i-ph-check-circle' : undefined"
            :ui="{ trailingIcon: 'text-success' }"
            @keydown.enter="handleConfirm"
          />
          <template #error="{ error }">
            <DmsFormErrorText :error="error" />
          </template>
        </UFormField>

        <!-- What went wrong (or the partial summary), then its reason. -->
        <UAlert
          v-if="notice"
          role="alert"
          :color="notice.tone"
          variant="subtle"
          :icon="
            notice.tone === 'error' ? 'i-ph-warning-circle' : 'i-ph-warning'
          "
          :title="notice.title"
          :description="notice.description"
          data-confirm-notice
        />
      </div>
    </template>

    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <UButton
          v-if="props.secondaryAction"
          :label="props.secondaryAction.label"
          :icon="props.secondaryAction.icon"
          variant="ghost"
          color="neutral"
          :loading="isSecondaryPending"
          :disabled="isPending"
          data-confirm-action="secondary"
          @click="handleSecondary"
        />
        <DmsModalEscHint
          class="max-sm:hidden"
          :label="
            $t(
              isSettled ? 'dms.confirm.esc_close_hint' : 'dms.confirm.esc_hint',
            )
          "
        />
        <UButton
          :label="
            isSettled
              ? $t('dms.confirm.close')
              : props.cancelLabel || $t('dms.confirm.cancel')
          "
          variant="outline"
          color="neutral"
          :disabled="isPending"
          data-confirm-action="cancel"
          @click="handleCancel"
        />
        <UButton
          v-if="!props.blocked && !isSettled"
          :label="props.confirmLabel || $t('dms.confirm.confirm')"
          :icon="props.confirmIcon"
          :color="props.color"
          :loading="isPending"
          data-confirm-action="confirm"
          @click="handleConfirm"
        />
      </div>
    </template>
  </UModal>
</template>
