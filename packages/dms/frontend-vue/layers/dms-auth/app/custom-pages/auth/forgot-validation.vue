<script setup lang="ts">
import { useTemplateRef } from "vue";
import { z } from "zod";
import type { FormSubmitEvent } from "@nuxt/ui";
import StageCard from "#dms-layout/app/entries/components/layout/StageCard";
import AuthBackLink from "../../build/components/AuthBackLink.vue";
import AuthFormAlert from "../../build/components/AuthFormAlert.vue";
import AuthResendCode from "../../build/components/AuthResendCode.vue";
import {
  type AuthFormHandle,
  useAuthFormError,
} from "../../build/composables/useAuthFormError";
import { useFirstCheckMessages } from "../../build/composables/useAuthFieldRules";
import {
  focusFirstFormError,
  REQUIRED_MESSAGE,
  useLiveFormErrors,
  useLocalizedSchema,
} from "#dms-core/app/composables/useFormValidation";
import { useHydrated } from "#dms-core/app/entries/composables/useHydrated";

const route = useDmsRoute();
const { t } = useI18n();
const toast = useToast();
const dmsApp = useDmsApp();
const { $authFetch } = useAuthFetch();
const { formError, showFormError, clearFormError, showError } =
  useAuthFormError();
const hydrated = useHydrated();

if (!route.query.email) {
  throw createDmsError({
    statusCode: HTTP_BAD_REQUEST,
    statusMessage: INVALID_REQUEST,
    message: "Missing required email parameter",
  });
}

const CODE_ERRORS = {
  "error.invalid_or_expired_token": "code",
} as const;
const COOLDOWN_DURATION = 60;

const email = computed(() => route.query.email);

const isLoading = ref(false);
const form = useTemplateRef<AuthFormHandle>("form");

const fields = z.object({ code: z.string().trim().min(1) });
type Schema = z.output<typeof fields>;
const schema = useLocalizedSchema(fields);
useFirstCheckMessages([REQUIRED_MESSAGE]);
const state = reactive<Partial<Schema>>({ code: undefined });
useLiveFormErrors(form, state);

const { cooldown, startCooldown } = useCooldown(COOLDOWN_DURATION);

onMounted(() => {
  startCooldown();
});

async function onSubmit(event: FormSubmitEvent<Schema>) {
  const token = event.data.code;
  try {
    isLoading.value = true;
    clearFormError();

    await $authFetch("/api/auth/validate-forgot-password-token", {
      method: "POST",
      body: {
        token,
        email: email.value,
      },
    });

    await dmsApp.runWithContext(() =>
      navigateDms({
        path: "/auth/recover",
        query: { token, email: email.value },
      }),
    );
  } catch (error: unknown) {
    await showError(error, "page.forgot.error_title", {
      fields: ["code"],
      codes: CODE_ERRORS,
      form,
    });
  } finally {
    isLoading.value = false;
  }
}

async function requestForgotPassword() {
  try {
    isLoading.value = true;

    await $authFetch("/api/auth/forgot-password", {
      method: "POST",
      body: {
        email: email.value,
      },
    });

    startCooldown();

    clearFormError();
    form.value?.setErrors([]);

    toast.add({
      title: t("page.validate.request_sended"),
      description: t("page.forgot.request_sent_description"),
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
  <StageCard icon="i-ph-envelope-simple" :title="$t('page.forgot.title_inbox')">
    <template #description>
      <i18n-t
        keypath="page.forgot.description_validation"
        tag="span"
        scope="global"
      >
        <template #email>
          <b>{{ email }}</b>
        </template>
      </i18n-t>
    </template>

    <UForm
      ref="form"
      :schema="schema"
      :state="state"
      novalidate
      class="mt-5.5 grid gap-4"
      @submit="onSubmit"
      @error="focusFirstFormError($event.errors)"
    >
      <AuthFormAlert :error="formError" />

      <UFormField :label="$t('page.auth.code.label')" name="code">
        <UInput
          v-model="state.code"
          :disabled="isLoading"
          autocomplete="one-time-code"
          spellcheck="false"
          size="lg"
          class="w-full"
          :ui="{ base: 'font-label tracking-widest uppercase' }"
        />
      </UFormField>

      <UButton
        :loading="isLoading"
        :disabled="!hydrated"
        :label="$t('page.forgot.reset_button')"
        type="submit"
        size="lg"
        class="justify-center"
        block
      />
    </UForm>

    <AuthResendCode
      :cooldown="cooldown"
      :disabled="isLoading"
      @resend="requestForgotPassword"
    />

    <AuthBackLink to="/auth" :label="$t('button.back_to_login')" />
  </StageCard>
</template>
