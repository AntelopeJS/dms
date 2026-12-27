<script setup lang="ts">
import { useTemplateRef } from "vue";
import DmsOtpInput from "#dms-ui/app/entries/components/form/OtpInput";
import {
  codeEntryError,
  REQUIRED_MESSAGE,
} from "#dms-core/app/composables/useFormValidation";
import { useCodeFieldError } from "../../../../composables/settings/security/useCodeFieldError";
import SecurityDialogFrame, {
  type SecurityDialogTone,
} from "./SecurityDialogFrame.vue";
import SecurityPanelField from "./SecurityPanelField.vue";

interface SecurityCodeModalProps {
  title: string;
  description: string;
  icon: string;
  tone?: SecurityDialogTone;
  codeLabel: string;
  confirmLabel: string;
  loading?: boolean;
  /** Offer to email a code (the email method has no code until asked). */
  canSendEmailCode?: boolean;
  /** Offer to type one of the backup codes instead. */
  canUseBackupCode?: boolean;
}

const props = withDefaults(defineProps<SecurityCodeModalProps>(), {
  tone: "error",
  loading: false,
  canSendEmailCode: false,
  canUseBackupCode: false,
});

const emit = defineEmits<{
  confirm: [code: string];
  sendCode: [];
}>();

const CODE_LENGTH = 6;
const BACKUP_FIELD_ID = "security-backup-code";

const isOpen = defineModel<boolean>("open", { default: false });
/** A code the API refused, shown under the cells; typing clears it. */
const error = defineModel<string | undefined>("error");
const { t } = useI18n();
const { processApiMessage } = useTranslation();
const digits = ref<string[]>([]);
const codeField = useTemplateRef<HTMLElement>("codeField");

const { flag } = useCodeFieldError(digits, error, codeField);

const isBackup = ref(false);
const backupCode = ref("");

const code = computed(() =>
  isBackup.value
    ? backupCode.value.trim().toUpperCase()
    : digits.value.join(""),
);

const submittedCode = ref<string | null>(null);

watch(isOpen, (open) => {
  if (!open) return;
  digits.value = [];
  backupCode.value = "";
  isBackup.value = false;
});

watch(backupCode, () => {
  error.value = undefined;
});

function switchEntry(): void {
  isBackup.value = !isBackup.value;
  error.value = undefined;
}

watch(code, () => {
  submittedCode.value = null;
});

watch(
  () => props.loading,
  (isLoading) => {
    if (!isLoading && !error.value) submittedCode.value = null;
  },
);

function confirm(): void {
  if (props.loading) return;

  const missing = isBackup.value
    ? !code.value && REQUIRED_MESSAGE
    : codeEntryError(digits.value, CODE_LENGTH);
  if (missing) {
    if (isBackup.value) error.value = processApiMessage(missing);
    else flag(processApiMessage(missing));
    return;
  }
  if (submittedCode.value === code.value) return;
  submittedCode.value = code.value;
  emit("confirm", code.value);
}
</script>

<template>
  <SecurityDialogFrame
    v-model:open="isOpen"
    :title="props.title"
    :icon="props.icon"
    :tone="props.tone"
    :confirm-label="props.confirmLabel"
    :loading="props.loading"
    @confirm="confirm"
  >
    <form class="grid gap-4" @submit.prevent="confirm">
      <p class="text-muted text-sm">{{ props.description }}</p>
      <SecurityPanelField
        v-if="isBackup"
        :field-id="BACKUP_FIELD_ID"
        :label="t('page.settings.security.proof.backup_label')"
        :error="error"
      >
        <template #default="{ describedby, invalid }">
          <UInput
            :id="BACKUP_FIELD_ID"
            v-model="backupCode"
            autocomplete="one-time-code"
            spellcheck="false"
            class="w-full"
            :ui="{ base: 'font-label tracking-widest uppercase' }"
            :color="invalid ? 'error' : undefined"
            :highlight="invalid"
            :aria-invalid="invalid || undefined"
            :aria-describedby="describedby"
          />
        </template>
      </SecurityPanelField>
      <div v-else ref="codeField" class="grid gap-2">
        <span class="text-highlighted text-md font-medium">
          {{ props.codeLabel }}
        </span>
        <DmsOtpInput
          v-model="digits"
          :label="props.codeLabel"
          :length="CODE_LENGTH"
          type="number"
          is-otp
          :error="error"
          @complete="confirm"
        />
        <UButton
          v-if="props.canSendEmailCode"
          variant="link"
          size="sm"
          class="w-fit px-0"
          :label="t('page.settings.two_factor.send_code')"
          @click="emit('sendCode')"
        />
      </div>
      <UButton
        v-if="props.canUseBackupCode"
        variant="link"
        size="sm"
        class="w-fit px-0"
        :label="
          isBackup
            ? t('page.settings.security.proof.use_code')
            : t('page.settings.security.proof.use_backup')
        "
        @click="switchEntry"
      />
    </form>
  </SecurityDialogFrame>
</template>
