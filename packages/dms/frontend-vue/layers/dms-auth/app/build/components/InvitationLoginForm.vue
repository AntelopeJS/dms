<script setup lang="ts">
import { useTemplateRef } from "vue";
import AuthFormAlert from "./AuthFormAlert.vue";
import DmsPasswordInput from "#dms-ui/app/entries/components/form/PasswordInput";
import {
  type AuthFormHandle,
  useAuthFormError,
} from "../composables/useAuthFormError";
import { useAuthFieldRules } from "../composables/useAuthFieldRules";
import { AUTH_LINK_CLASS } from "../utils/authStyles";
import { isTwoFactorRequired } from "../utils/twoFactorChallenge";
import {
  focusFirstFormError,
  REQUIRED_MESSAGE,
  useLiveFormErrors,
} from "#dms-core/app/composables/useFormValidation";
import { useHydrated } from "#dms-core/app/entries/composables/useHydrated";

const props = defineProps<{ email: string; invite: string }>();
const emit = defineEmits<{
  /** The account joined and is signed in. */
  joined: [];
  /** The server refused the sign-in: the page may know the invitation ended. */
  refused: [error: unknown];
}>();

const dmsApp = useDmsApp();
const homepage = useHomepage();
const { formError, clearFormError, showError } = useAuthFormError();
const form = useTemplateRef<AuthFormHandle>("form");
const hydrated = useHydrated();
const isLoading = ref(false);

const state = reactive({ email: props.email, password: "", keep_login: false });
const validate = useAuthFieldRules(() => ({
  password: state.password ? undefined : REQUIRED_MESSAGE,
}));
useLiveFormErrors(form, state);

async function onSubmit() {
  try {
    isLoading.value = true;
    clearFormError();
    const response: unknown = await $fetch("/auth/login", {
      method: "POST",
      body: { ...state, invite: props.invite },
    });
    if (isTwoFactorRequired(response)) {
      await dmsApp.runWithContext(() =>
        navigateDms({
          path: "/auth/2fa",
          query: {
            token: response.two_factor_token,
            methods: response.methods.join(","),
            invite: props.invite,
          },
        }),
      );
      return;
    }
    emit("joined");
    await dmsApp.runWithContext(() => usePostLoginRedirect(homepage));
  } catch (error: unknown) {
    emit("refused", error);
    await showError(error, "page.auth.error_title", {
      fields: ["password"],
      form,
    });
    isLoading.value = false;
  }
}
</script>

<template>
  <UForm
    ref="form"
    :validate="validate"
    :state="state"
    novalidate
    class="mt-5 grid gap-4"
    data-testid="invitation-login"
    @submit="onSubmit"
    @error="focusFirstFormError($event.errors)"
  >
    <AuthFormAlert :error="formError" />

    <UFormField :label="$t('form.email.label')" name="email">
      <UInput
        v-model="state.email"
        type="email"
        autocomplete="email"
        icon="i-ph-envelope-simple"
        size="lg"
        class="w-full"
        disabled
      />
    </UFormField>

    <UFormField
      :label="$t('form.password.label')"
      name="password"
      :ui="{ hint: 'font-sans text-xs' }"
    >
      <template #hint>
        <DmsLink to="/auth/forgot" :class="AUTH_LINK_CLASS">
          {{ $t("form.password.recover") }}
        </DmsLink>
      </template>

      <DmsPasswordInput
        v-model="state.password"
        size="lg"
        autocomplete="current-password"
        placeholder="••••••••"
      />
    </UFormField>

    <UFormField>
      <UCheckbox
        v-model="state.keep_login"
        :label="$t('page.auth.keep_login')"
      />
    </UFormField>

    <UButton
      :loading="isLoading"
      :disabled="!hydrated"
      :label="$t('page.signup.join_submit')"
      type="submit"
      size="lg"
      class="justify-center"
      block
    />
  </UForm>
</template>
