<script setup lang="ts">
import { useTemplateRef } from "vue";
import { z } from "zod";
import type { FormSubmitEvent } from "@nuxt/ui";
import StageCard from "#dms-layout/app/entries/components/layout/StageCard";
import AuthBackLink from "../../build/components/AuthBackLink.vue";
import AuthFormAlert from "../../build/components/AuthFormAlert.vue";
import {
  type AuthFormHandle,
  useAuthFormError,
} from "../../build/composables/useAuthFormError";
import { useFirstCheckMessages } from "../../build/composables/useAuthFieldRules";
import { AUTH_LINK_CLASS } from "../../build/utils/authStyles";
import {
  isTenantAssignmentRequired,
  noWorkspaceRoute,
} from "../../build/utils/noWorkspaceRoute";
import {
  focusFirstFormError,
  REQUIRED_MESSAGE,
  useLiveFormErrors,
  useLocalizedSchema,
} from "#dms-core/app/composables/useFormValidation";
import { useHydrated } from "#dms-core/app/entries/composables/useHydrated";
import { sanitizeRedirectPath } from "../../../shared/oauth";

const route = useDmsRoute();
const { formError, clearFormError, showError } = useAuthFormError();
const form = useTemplateRef<AuthFormHandle>("form");
const hydrated = useHydrated();

const token = computed(() => route.query.token || "");

const twoFactorTarget = computed(() => ({
  path: "/auth/2fa",
  query: withAccountsFlag(route.query, {
    token: token.value,
    methods: route.query.methods,
    invite: route.query.invite,
    provider: route.query.provider,
    redirect: route.query.redirect,
  }),
}));

const backToLoginTarget = computed(() => ({
  path: "/auth",
  query: withAccountsFlag(route.query, { redirect: route.query.redirect }),
}));

const isLoading = ref(false);

const fields = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .transform((code) => code.toUpperCase()),
});
type Schema = z.output<typeof fields>;
const schema = useLocalizedSchema(fields);
useFirstCheckMessages([REQUIRED_MESSAGE]);
const state = reactive<Partial<Schema>>({ code: undefined });
useLiveFormErrors(form, state);

async function onSubmit(payload: FormSubmitEvent<Schema>) {
  isLoading.value = true;
  clearFormError();
  try {
    const response: unknown = await $fetch("/auth/verify-2fa", {
      method: "POST",
      body: {
        token: token.value,
        code: payload.data.code,
        method: "backup",
        invite: route.query.invite,
      },
    });

    if (isTenantAssignmentRequired(response)) {
      await navigateDms(
        noWorkspaceRoute({ token: response.tenant_assignment_token }),
        { replace: true },
      );
      return;
    }

    await usePostLoginRedirect(sanitizeRedirectPath(route.query.redirect), {
      replace: true,
    });
  } catch (error: unknown) {
    await showError(error, "page.backup.error_title", {
      fields: ["code"],
      codes: { "error.invalid_backup_code": "code" },
      form,
    });
  } finally {
    isLoading.value = false;
  }
}
</script>

<template>
  <StageCard
    icon="i-ph-key"
    :title="$t('page.backup.title')"
    :description="$t('page.backup.description')"
  >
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

      <UFormField
        :label="$t('page.backup.code')"
        :help="$t('page.backup.code_help')"
        name="code"
      >
        <UInput
          v-model="state.code"
          :disabled="isLoading"
          autocomplete="one-time-code"
          spellcheck="false"
          placeholder="ABCD1234"
          size="lg"
          class="w-full"
          :ui="{ base: 'font-label tracking-widest uppercase' }"
        />
      </UFormField>

      <UButton
        :loading="isLoading"
        :disabled="!hydrated"
        :label="$t('page.2fa.verify')"
        type="submit"
        size="lg"
        class="justify-center"
        block
      />
    </UForm>

    <p class="text-muted text-md mt-5 text-center">
      <DmsLink :to="twoFactorTarget" :class="AUTH_LINK_CLASS">
        {{ $t("page.2fa.back_to_2fa") }}
      </DmsLink>
    </p>

    <AuthBackLink :to="backToLoginTarget" :label="$t('button.back_to_login')" />
  </StageCard>
</template>
