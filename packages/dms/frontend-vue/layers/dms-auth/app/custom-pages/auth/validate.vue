<script setup lang="ts">
import { nextTick, useTemplateRef } from "vue";
import type { FormSubmitEvent } from "@nuxt/ui";
import StageCard from "#dms-layout/app/entries/components/layout/StageCard";
import DmsOtpInput from "#dms-ui/app/entries/components/form/OtpInput";
import AuthFormAlert from "../../build/components/AuthFormAlert.vue";
import AuthResendCode from "../../build/components/AuthResendCode.vue";
import { useAuthFormError } from "../../build/composables/useAuthFormError";
import { codeEntryError } from "#dms-core/app/composables/useFormValidation";
import { useHydrated } from "#dms-core/app/entries/composables/useHydrated";
import { resolveApiErrorMessage } from "#dms-core/app/composables/resolveApiError";
import { sanitizeRedirectPath } from "../../../shared/oauth";

const route = useDmsRoute();
const { processApiMessage } = useTranslation();
const { t } = useI18n();
const toast = useToast();
const dmsApp = useDmsApp();
const homepage = useHomepage();
const { $authFetch } = useAuthFetch();
const { formError, showFormError, clearFormError, showError } =
  useAuthFormError();
const hydrated = useHydrated();

if (!useDmsRuntimeConfig().public.dms.mustValidateEmail) {
  throw createDmsError({
    statusCode: HTTP_BAD_REQUEST,
    statusMessage: INVALID_REQUEST,
    message: "Email validation is disabled",
  });
}

const { loggedIn } = useDmsUserSession();
const destination = sanitizeRedirectPath(route.query.redirect) || homepage;
const REPLACE = { replace: true } as const;
const REQUEST_ENDPOINT = "/api/auth/request-email-verification";
const ALREADY_VALIDATED = "error.email_already_validated";

const PIN_LENGTH = 6;

const CODE_ERRORS = {
  "error.invalid_token": "token",
  "error.token_expired": "token",
} as const;
const COOLDOWN_DURATION = 60;

const isLoading = ref(false);
const form = useTemplateRef("form");
const codeInput = useTemplateRef<{ focus: () => void }>("codeInput");
const codeError = ref<string>();

interface CodeState {
  pin?: string[];
}
const state = reactive<CodeState>({});

watch(
  () => state.pin,
  (digits) => {
    if (digits?.some(Boolean)) codeError.value = undefined;
  },
);

const { cooldown, startCooldown } = useCooldown(COOLDOWN_DURATION);

function openDestination() {
  return dmsApp.runWithContext(() =>
    usePostLoginRedirect(destination, REPLACE),
  );
}

async function requestFirstCode() {
  try {
    await $authFetch(REQUEST_ENDPOINT, {
      method: "POST",
      body: { keep_live_code: true },
    });
  } catch (error: unknown) {
    if (resolveApiErrorMessage(error) === ALREADY_VALIDATED)
      return openDestination();
    await showFormError(error, "page.validate.error_title");
  }
}

onMounted(async () => {
  if (!loggedIn.value) {
    await navigateDms(
      { path: "/auth", query: { redirect: destination } },
      REPLACE,
    );
    return;
  }
  startCooldown();
  await requestFirstCode();
});

async function onSubmit(event: FormSubmitEvent<CodeState>) {
  const missing = codeEntryError(event.data.pin, PIN_LENGTH);
  if (missing) {
    codeError.value = processApiMessage(missing);
    codeInput.value?.focus();
    return;
  }
  try {
    isLoading.value = true;
    clearFormError();
    codeError.value = undefined;
    await $authFetch("/api/auth/verify-email", {
      method: "POST",
      body: { token: (event.data.pin ?? []).join("") },
    });

    await openDestination();
  } catch (error: unknown) {
    const isCodeError = await showError(error, "page.validate.error_title", {
      fields: ["token"],
      codes: CODE_ERRORS,
      show: (_field, message) => {
        codeError.value = message;
      },
    });
    if (isCodeError) state.pin = [];
  } finally {
    isLoading.value = false;
  }

  if (codeError.value) {
    await nextTick();
    codeInput.value?.focus();
  }
}

function onUpdatePin(value: string[] | undefined) {
  if ((value ?? []).join("").length !== PIN_LENGTH) return;

  form.value?.submit();
}

async function requestEmailValidation() {
  try {
    isLoading.value = true;
    await $authFetch(REQUEST_ENDPOINT, { method: "POST" });

    startCooldown();
    clearFormError();

    toast.add({
      title: t("page.validate.request_sended"),
      description: t("page.validate.request_sended_description"),
      color: "success",
    });
  } catch (error: unknown) {
    await showFormError(error, "page.validate.error_title");
  } finally {
    isLoading.value = false;
  }
}
</script>

<template>
  <StageCard
    icon="i-ph-envelope-simple-open"
    :title="$t('page.validate.title')"
    :description="$t('page.validate.description')"
  >
    <UForm
      ref="form"
      :state="state"
      novalidate
      class="mt-5.5 grid gap-4"
      @submit="onSubmit"
    >
      <AuthFormAlert :error="formError" />

      <DmsOtpInput
        ref="codeInput"
        v-model="state.pin"
        :label="$t('page.auth.code.label')"
        size="xl"
        is-split
        is-centered
        :error="codeError"
        :length="PIN_LENGTH"
        :disabled="isLoading"
        is-otp
        @update:model-value="onUpdatePin"
      />

      <UButton
        :loading="isLoading"
        :disabled="!hydrated"
        :label="$t('page.validate.submit')"
        type="submit"
        size="lg"
        class="justify-center"
        block
      />
    </UForm>

    <AuthResendCode
      :cooldown="cooldown"
      :disabled="isLoading"
      @resend="requestEmailValidation"
    />
  </StageCard>
</template>
