<script setup lang="ts">
import { useTemplateRef } from "vue";
import { isObject, isString } from "#dms-core/app/utils/type-check";
import { resolveFieldErrors } from "#dms-core/app/composables/useFieldErrors";
import { useSecurityFormat } from "../../../../composables/settings/security/useSecurityFormat";
import {
  SECURITY_ENDPOINT,
  useSecurityOverview,
} from "../../../../composables/settings/security/useSecurityOverview";
import {
  type SessionHandoff,
  useSessionHandoff,
} from "../../../../composables/security/useSessionHandoff";
import SecurityPasswordModal from "./SecurityPasswordModal.vue";
import SecurityProofModal from "./SecurityProofModal.vue";

/** A provider account that signs in to this one, as the API lists it. */
interface LoginProvider {
  id: string;
  name: string;
  icon: string;
  email: string;
  linkedAt: string;
}

interface UnlinkResponse {
  count: number;
  sessionHandoff?: SessionHandoff;
}

const PROVIDERS_URL = `${SECURITY_ENDPOINT}/providers`;
const UNLINK_URL = `${PROVIDERS_URL}/unlink`;
const INVALID_PASSWORD_KEY =
  "page.settings.security.errors.invalid_current_password";
const PASSWORD_ERRORS = {
  "error.invalid_current_password": "currentPassword",
} as const;

function isLoginProvider(value: unknown): value is LoginProvider {
  return (
    value !== null &&
    isObject(value) &&
    [value.id, value.name, value.icon, value.email, value.linkedAt].every(
      isString,
    )
  );
}

const { t } = useI18n();
const toast = useToast();
const { presentError } = useApiErrorPresenter();
const { $authFetch } = useAuthFetch();
const adoptSessionHandoff = useSessionHandoff();
const { overview, refresh: refreshOverview } = useSecurityOverview();
const { formatDate, errorMessage } = useSecurityFormat();

const list = useApiData<LoginProvider[]>(PROVIDERS_URL, {
  transform: (providers) =>
    Array.isArray(providers) ? providers.filter(isLoginProvider) : [],
});
const providers = computed(() => list.data.value ?? []);
const hasPassword = computed(() => overview.value?.hasPassword ?? true);
/** Nothing else signs in to the account: the API refuses to unlink it. */
const isOnlyWayIn = computed(
  () => !hasPassword.value && providers.value.length === 1,
);

const unlinking = ref<LoginProvider>();
const isSaving = ref(false);
const isPasswordOpen = ref(false);
const passwordError = ref<string>();
const proof = useTemplateRef<InstanceType<typeof SecurityProofModal>>("proof");

function isPasswordError(
  error: Parameters<typeof resolveFieldErrors>[0],
): boolean {
  return (
    resolveFieldErrors(error, {
      fields: ["currentPassword"],
      codes: PASSWORD_ERRORS,
    }).fields.length > 0
  );
}

async function unlink(currentPassword?: string): Promise<void> {
  const provider = unlinking.value;
  if (!provider) return;
  isSaving.value = true;
  passwordError.value = undefined;
  try {
    const response = await proof.value?.prove((code) =>
      $authFetch<UnlinkResponse>(UNLINK_URL, {
        method: "POST",
        body: { id: provider.id, currentPassword, code },
      }),
    );
    if (!response) return;
    isPasswordOpen.value = false;
    toast.add({
      title: t("page.settings.security.providers.unlinked", {
        provider: provider.name,
      }),
      color: "success",
    });
    await adoptSessionHandoff(response.sessionHandoff).catch((error) =>
      presentError(error, { fallbackKey: "error.session_expired" }),
    );
    await Promise.all([list.refresh({ dedupe: "defer" }), refreshOverview()]);
  } catch (error) {
    if (isPasswordError(error)) {
      passwordError.value = errorMessage(error, INVALID_PASSWORD_KEY);
      return;
    }
    presentError(error, {
      fallbackKey: "page.settings.security.providers.error",
    });
  } finally {
    isSaving.value = false;
  }
}

async function startUnlink(provider: LoginProvider): Promise<void> {
  unlinking.value = provider;
  if (hasPassword.value) isPasswordOpen.value = true;
  else await unlink();
}
</script>

<template>
  <DmsSectionPanel
    v-if="providers.length"
    id="login-providers"
    class="scroll-mt-6"
    title="$page.settings.security.providers_title"
    description="$page.settings.security.providers_description"
  >
    <DmsFieldRow v-for="provider in providers" :key="provider.id">
      <template #label>
        <DmsListRow bare :icon="provider.icon">
          {{ provider.name }}
          <template #meta>
            <span class="break-all">{{ provider.email }}</span>
            <span>
              {{
                t("page.settings.security.providers.linked", {
                  date: formatDate(provider.linkedAt),
                })
              }}
            </span>
            <span v-if="isOnlyWayIn">
              {{ t("page.settings.security.providers.only_way_in") }}
            </span>
          </template>
        </DmsListRow>
      </template>
      <UButton
        color="neutral"
        variant="ghost"
        size="sm"
        :disabled="isOnlyWayIn"
        :loading="isSaving && unlinking?.id === provider.id"
        :label="t('page.settings.security.providers.unlink')"
        :aria-label="
          t('page.settings.security.providers.unlink_named', {
            provider: provider.name,
          })
        "
        @click="startUnlink(provider)"
      />
    </DmsFieldRow>

    <SecurityPasswordModal
      v-model:open="isPasswordOpen"
      v-model:error="passwordError"
      :title="
        t('page.settings.security.providers.unlink_title', {
          provider: unlinking?.name ?? '',
        })
      "
      :description="t('page.settings.security.providers.unlink_description')"
      icon="i-ph-plugs"
      tone="error"
      :confirm-label="t('page.settings.security.providers.unlink_confirm')"
      :loading="isSaving"
      @confirm="unlink"
    />
    <SecurityProofModal ref="proof" />
  </DmsSectionPanel>
</template>
