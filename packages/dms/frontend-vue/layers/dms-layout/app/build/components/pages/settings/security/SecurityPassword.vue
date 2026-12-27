<script setup lang="ts">
import { useTemplateRef } from "vue";
import { TEXT_LINK_CLASS } from "#dms-ui/app/entries/utils/textLink";
import { useSecurityFormat } from "../../../../composables/settings/security/useSecurityFormat";
import {
  SECURITY_ENDPOINT,
  useSecurityOverview,
} from "../../../../composables/settings/security/useSecurityOverview";
import SecurityEditPanel from "./SecurityEditPanel.vue";
import SecurityPanelField from "./SecurityPanelField.vue";
import SecurityProofModal from "./SecurityProofModal.vue";
import {
  type SessionHandoff,
  useSessionHandoff,
} from "../../../../composables/security/useSessionHandoff";
import DmsPasswordInput from "#dms-ui/app/entries/components/form/PasswordInput";
import { useFormDirty } from "#dms-ui/app/composables/unsaved-changes/useFormDirty";
import { resolveFieldErrors } from "#dms-core/app/composables/useFieldErrors";
import {
  PASSWORD_RULES_MESSAGE,
  REQUIRED_MESSAGE,
} from "#dms-core/app/composables/useFormValidation";

interface PasswordChangeResponse {
  passwordChangedAt: string;
  signedOutSessions: number;
  sessionHandoff?: SessionHandoff;
}

const PASSWORD_URL = `${SECURITY_ENDPOINT}/password`;
const FORGOT_PASSWORD_PATH = "/auth/forgot";
const INVALID_CURRENT_PASSWORD = "error.invalid_current_password";
const FORM_ID = "security-password-form";
const CURRENT_FIELD_ID = "security-current-password";
const NEW_FIELD_ID = "security-new-password";
const CONFIRM_FIELD_ID = "security-confirm-password";

const { t } = useI18n();
const toast = useToast();
const { presentError } = useApiErrorPresenter();
const { $authFetch } = useAuthFetch();
const { processApiMessage } = useTranslation();
const { overview, refresh } = useSecurityOverview();
const { formatDate, daysSince } = useSecurityFormat();
const { passwordSchema } = usePasswordStrength(ref(""));
const adoptSessionHandoff = useSessionHandoff();

const isEditing = ref(false);
const isSaving = ref(false);
const currentPassword = ref("");
const newPassword = ref("");
const confirmPassword = ref("");
const isCurrentInvalid = ref(false);
const proof = useTemplateRef<InstanceType<typeof SecurityProofModal>>("proof");

const isSubmitted = ref(false);

const { dirty: isDirty } = useFormDirty(
  () => ({
    currentPassword: currentPassword.value,
    newPassword: newPassword.value,
    confirmPassword: confirmPassword.value,
  }),
  {
    initial: () => ({
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    }),
  },
);
const isNewTouched = ref(false);
const isConfirmTouched = ref(false);

const hasPassword = computed(() => overview.value?.hasPassword ?? true);
const description = computed(() =>
  overview.value?.hasPassword
    ? "$page.settings.security.password_description"
    : "$page.settings.security.password_description_without_current",
);
const otherSessions = computed(() =>
  Math.max(0, (overview.value?.activeSessions ?? 1) - 1),
);

const changedAt = computed(() => overview.value?.passwordChangedAt ?? null);
const currentError = computed(() => {
  if (isCurrentInvalid.value) {
    return t("page.settings.security.errors.invalid_current_password");
  }
  return isSubmitted.value && hasPassword.value && !currentPassword.value
    ? processApiMessage(REQUIRED_MESSAGE)
    : undefined;
});
const newError = computed(() => {
  if (!isSubmitted.value && !isNewTouched.value) return undefined;
  if (!newPassword.value) return processApiMessage(REQUIRED_MESSAGE);
  return passwordSchema.safeParse(newPassword.value).success
    ? undefined
    : processApiMessage(PASSWORD_RULES_MESSAGE);
});
const confirmError = computed(() => {
  if (!isSubmitted.value && !isConfirmTouched.value) return undefined;
  if (!confirmPassword.value) return processApiMessage(REQUIRED_MESSAGE);
  return confirmPassword.value === newPassword.value
    ? undefined
    : t("page.settings.security.password.mismatch");
});

watch(currentPassword, () => {
  isCurrentInvalid.value = false;
});

function resetForm(): void {
  currentPassword.value = "";
  newPassword.value = "";
  confirmPassword.value = "";
  isCurrentInvalid.value = false;
  isSubmitted.value = false;
  isNewTouched.value = false;
  isConfirmTouched.value = false;
}

/** Focuses the first field in error, in page order. */
async function focusFirstError(): Promise<boolean> {
  const fieldId = [
    [currentError.value, CURRENT_FIELD_ID],
    [newError.value, NEW_FIELD_ID],
    [confirmError.value, CONFIRM_FIELD_ID],
  ].find(([message]) => !!message)?.[1];
  if (!fieldId) return false;
  await nextTick();
  document.getElementById(fieldId)?.focus();
  return true;
}

function announceSuccess(response: PasswordChangeResponse): void {
  toast.add({
    title: t("page.settings.security.password.updated"),
    description: response.signedOutSessions
      ? t(
          "page.settings.security.password.signed_out",
          { count: response.signedOutSessions },
          response.signedOutSessions,
        )
      : undefined,
    color: "success",
  });
}

async function submit(): Promise<void> {
  if (isSaving.value) return;
  isSubmitted.value = true;
  isCurrentInvalid.value = false;
  if (await focusFirstError()) return;
  isSaving.value = true;
  isCurrentInvalid.value = false;
  try {
    const response = await proof.value?.prove((code) =>
      $authFetch<PasswordChangeResponse>(PASSWORD_URL, {
        method: "POST",
        body: {
          currentPassword: hasPassword.value
            ? currentPassword.value
            : undefined,
          password: newPassword.value,
          code,
        },
      }),
    );
    if (!response) return;
    announceSuccess(response);
    isEditing.value = false;
    await adoptSessionHandoff(response.sessionHandoff).catch((error) =>
      presentError(error, { fallbackKey: "error.session_expired" }),
    );
    await refresh();
  } catch (error) {
    const isCurrentRefused =
      resolveFieldErrors(error, {
        fields: ["currentPassword"],
        codes: { [INVALID_CURRENT_PASSWORD]: "currentPassword" },
      }).fields.length > 0;
    if (isCurrentRefused) {
      isCurrentInvalid.value = true;
      await nextTick();
      document.getElementById(CURRENT_FIELD_ID)?.focus();
      return;
    }
    presentError(error, {
      fallbackKey: "page.settings.security.password.error",
    });
  } finally {
    isSaving.value = false;
  }
}
</script>

<template>
  <DmsSectionPanel
    id="password"
    class="scroll-mt-6"
    title="$page.settings.security.password_title"
    :description="description"
  >
    <SecurityEditPanel
      v-model:open="isEditing"
      :form-id="FORM_ID"
      :trigger-label="
        hasPassword
          ? t('page.settings.security.password.change')
          : t('page.settings.security.password.set')
      "
      :editing-label="t('page.settings.security.password.editing')"
      :submit-label="t('page.settings.security.password.submit')"
      :loading="isSaving"
      :dirty="isDirty"
      @open="resetForm"
      @submit="submit"
    >
      <template #label>
        <DmsListRow bare icon="i-ph-password">
          {{ t("page.settings.security.password.label") }}
          <template #meta>
            <span v-if="!overview" aria-hidden="true" class="flex h-[1lh]">
              <USkeleton
                :aria-label="t('dms.a11y.loading')"
                class="my-auto h-2.5 w-52"
              />
            </span>
            <template v-else-if="!hasPassword">
              <span>{{ t("page.settings.security.password.not_set") }}</span>
            </template>
            <template v-else-if="changedAt">
              <span>
                {{
                  t("page.settings.security.password.last_changed", {
                    date: formatDate(changedAt),
                  })
                }}
              </span>
              <span class="tabular-nums">
                {{
                  t(
                    "page.settings.security.changed_days_ago",
                    { count: daysSince(changedAt) },
                    daysSince(changedAt),
                  )
                }}
              </span>
            </template>
            <span v-else>
              {{ t("page.settings.security.password.never_changed") }}
            </span>
          </template>
        </DmsListRow>
      </template>

      <SecurityPanelField
        v-if="hasPassword"
        :field-id="CURRENT_FIELD_ID"
        :label="t('page.settings.security.password.current')"
        :error="currentError"
        alone
      >
        <template #default="{ describedby, invalid }">
          <DmsPasswordInput
            :id="CURRENT_FIELD_ID"
            v-model="currentPassword"
            has-lock-icon
            autocomplete="current-password"
            :invalid="invalid"
            :aria-describedby="describedby"
          />
        </template>
        <template #after>
          <DmsLink
            :to="FORGOT_PASSWORD_PATH"
            :class="[TEXT_LINK_CLASS, 'w-fit text-xs']"
          >
            {{ t("page.settings.security.password.forgot") }}
          </DmsLink>
        </template>
      </SecurityPanelField>
      <SecurityPanelField
        :field-id="NEW_FIELD_ID"
        :label="t('page.settings.security.password.new')"
        :error="newError"
      >
        <template #default="{ describedby, invalid }">
          <DmsPasswordInput
            :id="NEW_FIELD_ID"
            v-model="newPassword"
            has-lock-icon
            autocomplete="new-password"
            :invalid="invalid"
            :aria-describedby="describedby"
            @blur="isNewTouched = true"
          />
        </template>
      </SecurityPanelField>
      <SecurityPanelField
        :field-id="CONFIRM_FIELD_ID"
        :label="t('page.settings.security.password.confirm')"
        :error="confirmError"
      >
        <template #default="{ describedby, invalid }">
          <DmsPasswordInput
            :id="CONFIRM_FIELD_ID"
            v-model="confirmPassword"
            has-lock-icon
            autocomplete="new-password"
            :placeholder="
              t('page.settings.security.password.confirm_placeholder')
            "
            :invalid="invalid"
            :aria-describedby="describedby"
            @blur="isConfirmTouched = true"
          />
        </template>
      </SecurityPanelField>
      <DmsPasswordRules
        class="col-span-full"
        variant="summary"
        :password="newPassword"
      >
        <template #head="{ met, total }">
          {{ t("page.settings.security.password.rules_head", { met, total }) }}
        </template>
      </DmsPasswordRules>

      <template #footer>
        <p v-if="otherSessions > 0" class="text-muted text-sm">
          {{
            t(
              "page.settings.security.password.sign_out_others_hint",
              { count: otherSessions },
              otherSessions,
            )
          }}
        </p>
      </template>
    </SecurityEditPanel>
    <SecurityProofModal ref="proof" />
  </DmsSectionPanel>
</template>
