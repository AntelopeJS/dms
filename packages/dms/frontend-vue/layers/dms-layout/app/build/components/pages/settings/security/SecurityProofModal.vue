<script setup lang="ts">
import {
  INVALID_CODE_KEY,
  isCodeError,
} from "../../../../composables/settings/security/codeRefusal";
import { useEmailedCode } from "../../../../composables/settings/security/useEmailedCode";
import { useSecurityFormat } from "../../../../composables/settings/security/useSecurityFormat";
import { useSecurityOverview } from "../../../../composables/settings/security/useSecurityOverview";
import SecurityCodeModal from "./SecurityCodeModal.vue";
import { DIALOG_SWAP_MS } from "./SecurityDialogFrame.vue";

/** The change that waits for its code. */
interface PendingProof {
  submit: (code: string) => Promise<void>;
  cancel: () => void;
}

const PROOF_CODE_REQUIRED = "error.proof_code_required";

const { t } = useI18n();
const { overview } = useSecurityOverview();
const { errorCode, errorMessage } = useSecurityFormat();
const sendEmailCode = useEmailedCode();

const isOpen = ref(false);
const isSending = ref(false);
const codeError = ref<string>();
let pending: PendingProof | undefined;

const methods = computed(() => overview.value?.twoFactor.methods ?? []);
const canSendEmailCode = computed(
  () => !methods.value.length || methods.value.includes("email"),
);
const codeLabel = computed(() => {
  if (!methods.value.includes("totp"))
    return t("page.settings.security.two_factor.code_label_email");
  return methods.value.includes("email")
    ? t("page.settings.security.two_factor.code_label_any")
    : t("page.settings.security.two_factor.code_label_totp");
});
const description = computed(() =>
  methods.value.length
    ? t("page.settings.security.proof.description_factor")
    : t("page.settings.security.proof.description_email", {
        email: overview.value?.email ?? "",
      }),
);

function giveUp(): void {
  pending?.cancel();
  pending = undefined;
}

watch(isOpen, (open) => {
  if (!open && !isSending.value) giveUp();
});

/**
 * Sends a change of the account's credentials. When the API asks for a code
 * with it, the dialog takes one and sends the change again. Closing the dialog
 * does not withdraw a change already sent with its code: its answer still
 * comes back.
 *
 * @param send Sends the change, with the code once there is one
 * @param beforeAsking Runs before the dialog opens, to close another one
 * @returns What the API answered, or `undefined` when the user gave up
 */
async function prove<T>(
  send: (code?: string) => Promise<T>,
  beforeAsking?: () => Promise<void>,
): Promise<T | undefined> {
  try {
    return await send();
  } catch (error) {
    if (errorCode(error) !== PROOF_CODE_REQUIRED) throw error;
  }
  await beforeAsking?.();
  return askCode(send);
}

function askCode<T>(
  send: (code: string) => Promise<T>,
): Promise<T | undefined> {
  codeError.value = undefined;
  isOpen.value = true;
  return new Promise((resolve, reject) => {
    const leave = (settle: () => void) => {
      pending = undefined;
      isOpen.value = false;
      setTimeout(settle, DIALOG_SWAP_MS);
    };
    pending = {
      cancel: () => resolve(undefined),
      submit: async (code) => {
        try {
          const answer = await send(code);
          leave(() => resolve(answer));
        } catch (error) {
          if (isCodeError(error))
            codeError.value = errorMessage(error, INVALID_CODE_KEY);
          else leave(() => reject(error));
        }
      },
    };
  });
}

async function confirm(code: string): Promise<void> {
  isSending.value = true;
  codeError.value = undefined;
  await pending?.submit(code);
  isSending.value = false;
  if (!isOpen.value) giveUp();
}

defineExpose({ prove });
</script>

<template>
  <SecurityCodeModal
    v-model:open="isOpen"
    v-model:error="codeError"
    :title="t('page.settings.security.proof.title')"
    :description="description"
    icon="i-ph-shield-check"
    tone="primary"
    :code-label="codeLabel"
    :confirm-label="t('page.settings.security.proof.confirm')"
    :loading="isSending"
    :can-send-email-code="canSendEmailCode"
    :can-use-backup-code="methods.length > 0"
    @confirm="confirm"
    @send-code="sendEmailCode"
  />
</template>
