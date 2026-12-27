<script setup lang="ts">
import { ownValue } from "#dms-core/app/utils/own-value";
import type { ComponentInfo } from "#dms-core/app/types/page";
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
import DmsModalEscHint from "../../build/components/modal/ModalEscHint.vue";
import {
  ConfirmActionError,
  type ConfirmBodyRender,
  type ConfirmColor,
  type ConfirmHandlerResult,
  type ConfirmInitialFocus,
  type ConfirmImpact,
  type ConfirmNotice,
  type ConfirmPartialOutcome,
  type ConfirmSecondaryAction,
  ConfirmTextError,
  type ConfirmValues,
} from "../../composables/confirm/types";
import { isConfirmTextMatch } from "../../build/composables/confirm/confirmTextMatch";
import { useStudioAtoms } from "../../build/composables/layout/studioAtoms";
import type { ConfirmDialogField } from "#dms-core/app/types/confirm-dialog";
import {
  fieldErrorMessage,
  resolveFieldErrors,
} from "#dms-core/app/composables/useFieldErrors";

interface ConfirmModalProps {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /**
   * The button focused on open; left out, the dialog's first focusable
   * element (its close button) as before.
   */
  initialFocus?: ConfirmInitialFocus;
  color?: ConfirmColor;
  /** Leading icon of the confirm button. */
  confirmIcon?: string;
  /** Acknowledge-only: no confirm button, cancel closes (resolves `false`). */
  blocked?: boolean;
  /** Header icon; defaults per colour, `false` gives the minimal layout. */
  icon?: string | false;
  /** Dependents listed above the actions ("Orders 48, Invoices 12…"). */
  impact?: ConfirmImpact[];
  /** Extra body content as a render function (see the `body` slot). */
  body?: ConfirmBodyRender;
  /**
   * Text the user must type (exactly, trimmed): confirming with the field
   * empty or different flags it under the field instead.
   */
  confirmText?: string;
  /** Compares the typed text with `confirmText` ignoring case. */
  confirmTextCaseInsensitive?: boolean;
  /**
   * Fields filled in before confirming (labels resolved); their values reach
   * `onConfirm`, and a field error it rejects with shows under its field.
   */
  fields?: ConfirmDialogField[];
  /** A component drawn in the body, bound to the fields' values. */
  component?: ComponentInfo;
  /**
   * A button next to cancel and confirm that leaves the modal open: its
   * `run` is awaited, the button loading; a rejection shows in the alert.
   */
  secondaryAction?: ConfirmSecondaryAction;
  /** Checks the body fields first; `false` keeps the modal open. */
  validate?: () => boolean | Promise<boolean>;
  /**
   * Awaited on confirm: the modal stays open, loading, until it settles.
   * A rejection is shown in an error alert, the modal open for a retry;
   * resolving `false` keeps it open (the handler reported the problem);
   * a partial outcome turns it into an acknowledgement of what went through.
   */
  onConfirm?: (values: ConfirmValues) => ConfirmHandlerResult;
}

interface ConfirmModalSlots {
  /** Extra content under the impact list (a select, a note…). */
  body?: () => ReturnType<Slot>;
}

interface ConfirmModalEmits {
  (e: "close", value: boolean): void;
}

const props = withDefaults(defineProps<ConfirmModalProps>(), {
  description: "",
  confirmLabel: undefined,
  cancelLabel: undefined,
  initialFocus: undefined,
  color: "primary",
  confirmIcon: undefined,
  blocked: false,
  icon: undefined,
  impact: () => [],
  body: undefined,
  confirmText: undefined,
  confirmTextCaseInsensitive: false,
  fields: () => [],
  component: undefined,
  secondaryAction: undefined,
  validate: undefined,
  onConfirm: undefined,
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

let isClosed = false;

function close(value: boolean) {
  isClosed = true;
  isOpen.value = false;
  emit("close", value);
}

const isPartialOutcome = (
  value: Awaited<ReturnType<NonNullable<ConfirmModalProps["onConfirm"]>>>,
): value is ConfirmPartialOutcome =>
  isObject(value) && value !== null && "partial" in value;

function resolveConfirmationFailure(
  error: Parameters<ApiErrorPresenter["resolveError"]>[0],
): ApiErrorNotice | null {
  const action = error instanceof ConfirmActionError ? error : undefined;
  return resolveError(error, {
    fallbackKey: action?.message ?? "dms.action_error.generic",
    params: action?.params,
  });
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
  typedError.value = undefined;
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
      const resolved = resolveConfirmationFailure(error);
      notice.value = resolved
        ? { title: resolved.message, tone: resolved.severity }
        : undefined;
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
    if (isClosed) return;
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
    const resolved = resolveConfirmationFailure(error);
    notice.value = resolved
      ? { title: resolved.message, tone: resolved.severity }
      : undefined;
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
            <template v-if="error">
              <UIcon name="i-ph-warning-circle" class="size-3.5 shrink-0" />
              {{ error }}
            </template>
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
            <template v-if="error">
              <UIcon name="i-ph-warning-circle" class="size-3.5 shrink-0" />
              {{ error }}
            </template>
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
