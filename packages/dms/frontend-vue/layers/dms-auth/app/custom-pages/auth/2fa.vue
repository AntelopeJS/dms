<script setup lang="ts">
import { nextTick, useTemplateRef } from "vue";
import StageCard from "#dms-layout/app/entries/components/layout/StageCard";
import AuthBackLink from "../../build/components/AuthBackLink.vue";
import DmsOtpInput from "#dms-ui/app/entries/components/form/OtpInput";
import AuthFormAlert from "../../build/components/AuthFormAlert.vue";
import { useAuthFormError } from "../../build/composables/useAuthFormError";
import { AUTH_LINK_CLASS } from "../../build/utils/authStyles";
import {
  isTenantAssignmentRequired,
  noWorkspaceRoute,
} from "../../build/utils/noWorkspaceRoute";
import { codeEntryError } from "#dms-core/app/composables/useFormValidation";
import { useHydrated } from "#dms-core/app/entries/composables/useHydrated";
import { sanitizeRedirectPath } from "../../../shared/oauth";

type TwoFactorMethod = "totp" | "email";

const { t } = useI18n();
const toast = useToast();
const route = useDmsRoute();
const { processApiMessage } = useTranslation();
const { formError, showFormError, clearFormError, showError } =
  useAuthFormError();
const hydrated = useHydrated();

const token = computed(() => route.query.token || "");
const availableMethods = computed(() =>
  (route.query.methods || "").split(",").filter(Boolean),
);

const PIN_LENGTH = 6;

const CODE_ERRORS = {
  "error.invalid_2fa_code": "code",
  "error.2fa_code_expired": "code",
} as const;

const METHOD_ICONS: Record<TwoFactorMethod, string> = {
  totp: "i-ph-device-mobile",
  email: "i-ph-envelope-simple",
};

const METHOD_DESCRIPTION_KEYS: Record<TwoFactorMethod, string> = {
  totp: "page.2fa.description_totp",
  email: "page.2fa.description_email",
};

const isLoading = ref(false);
const activeMethod = ref<TwoFactorMethod>("totp");
const pin = ref<string[]>([]);
const isEmailSent = ref(false);
const codeError = ref<string>();
const codeInput = useTemplateRef<{ focus: () => void }>("codeInput");

watch(pin, (digits) => {
  if (digits.some(Boolean)) codeError.value = undefined;
});

const hasTotp = computed(() => availableMethods.value.includes("totp"));
const hasEmail = computed(() => availableMethods.value.includes("email"));
const isCodeVisible = computed(
  () => activeMethod.value === "totp" || isEmailSent.value,
);

const backToLoginTarget = computed(() => ({
  path: "/auth",
  query: withAccountsFlag(route.query, { redirect: route.query.redirect }),
}));

const backupTarget = computed(() => ({
  path: "/auth/backup",
  query: withAccountsFlag(route.query, {
    token: token.value,
    methods: route.query.methods,
    invite: route.query.invite,
    provider: route.query.provider,
    redirect: route.query.redirect,
  }),
}));

watchEffect(() => {
  if (!hasTotp.value && hasEmail.value) {
    activeMethod.value = "email";
  }
});

async function requestEmailCode() {
  try {
    await $fetch("/auth/request-2fa-email", {
      method: "POST",
      body: { token: token.value },
    });
    isEmailSent.value = true;
    clearFormError();
    toast.add({
      title: t("page.2fa.email_sent"),
      color: "success",
    });
  } catch (error: unknown) {
    await showFormError(error, "page.2fa.email_error");
  }
}

async function verify() {
  const missing = codeEntryError(pin.value, PIN_LENGTH);
  if (missing) {
    codeError.value = processApiMessage(missing);
    codeInput.value?.focus();
    return;
  }
  const code = pin.value.join("");

  isLoading.value = true;
  clearFormError();
  codeError.value = undefined;
  try {
    const response: unknown = await $fetch("/auth/verify-2fa", {
      method: "POST",
      body: {
        token: token.value,
        code,
        method: activeMethod.value,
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
    pin.value = [];
    await showError(error, "page.2fa.error_title", {
      fields: ["code"],
      codes: CODE_ERRORS,
      show: (_field, message) => {
        codeError.value = message;
      },
    });
    await nextTick();
    codeInput.value?.focus();
  } finally {
    isLoading.value = false;
  }
}

function switchMethod(method: TwoFactorMethod) {
  activeMethod.value = method;
  pin.value = [];
  isEmailSent.value = false;
  codeError.value = undefined;
  clearFormError();
}
</script>

<template>
  <StageCard
    :icon="METHOD_ICONS[activeMethod]"
    :title="
      route.query.provider
        ? $t('page.2fa.link_title', { provider: route.query.provider })
        : $t('page.2fa.title')
    "
    :description="$t(METHOD_DESCRIPTION_KEYS[activeMethod])"
  >
    <form class="mt-5.5 grid gap-4" @submit.prevent="verify">
      <AuthFormAlert :error="formError" />

      <UButton
        v-if="!isCodeVisible"
        :label="$t('page.2fa.send_email')"
        icon="i-ph-paper-plane-tilt"
        size="lg"
        class="justify-center"
        block
        @click="requestEmailCode"
      />

      <template v-else>
        <DmsOtpInput
          ref="codeInput"
          v-model="pin"
          :label="$t('page.auth.code.label')"
          size="xl"
          is-split
          is-centered
          :length="PIN_LENGTH"
          :error="codeError"
        />
        <UButton
          :loading="isLoading"
          :disabled="!hydrated"
          :label="$t('page.2fa.verify')"
          type="submit"
          size="lg"
          class="justify-center"
          block
        />
      </template>
    </form>

    <div class="text-muted text-md mt-5 flex flex-col items-center gap-1.5">
      <UButton
        v-if="hasEmail && activeMethod === 'totp'"
        type="button"
        color="primary"
        variant="link"
        :class="[AUTH_LINK_CLASS, 'hover:text-primary active:text-primary']"
        @click="switchMethod('email')"
      >
        {{ $t("page.2fa.use_email") }}
      </UButton>
      <UButton
        v-if="hasTotp && activeMethod === 'email'"
        type="button"
        color="primary"
        variant="link"
        :class="[AUTH_LINK_CLASS, 'hover:text-primary active:text-primary']"
        @click="switchMethod('totp')"
      >
        {{ $t("page.2fa.use_totp") }}
      </UButton>
      <DmsLink :to="backupTarget" :class="AUTH_LINK_CLASS">
        {{ $t("page.2fa.use_backup") }}
      </DmsLink>
    </div>

    <AuthBackLink :to="backToLoginTarget" :label="$t('button.back_to_login')" />
  </StageCard>
</template>
