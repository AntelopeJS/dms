<script setup lang="ts">
import { pageRoutePath } from "#dms-core/app/utils/pageRoutes";
import { isBoolean, isObject, isString } from "#dms-core/app/utils/type-check";
import { readFetchNotFound } from "#dms-ui/app/entries/utils/fetchNotFound";

type AgentScope = "read" | "read-write";

/** A workspace the member may connect the agent to. */
interface ConsentWorkspace {
  tenantId: string;
  name: string;
  mayWrite: boolean;
}

/** The authorization request as the backend describes it. */
interface ConsentRequest {
  clientName: string;
  clientIdHost?: string;
  redirectHost: string;
  requestedScope: AgentScope;
  workspaces: ConsentWorkspace[];
}

interface ConsentAnswer {
  redirectTo: string;
}

const CONSENT_ENDPOINT = pageRoutePath("/settings/user/agent-consent");
const REQUEST_PARAM = "request";
/** A redirect the browser loads itself; any other scheme opens an application. */
const WEB_ADDRESS = /^https?:/i;

function isScope(value: unknown): value is AgentScope {
  return value === "read" || value === "read-write";
}

function isWorkspace(value: unknown): value is ConsentWorkspace {
  return (
    isObject(value) &&
    value !== null &&
    isString(value.tenantId) &&
    isString(value.name) &&
    isBoolean(value.mayWrite)
  );
}

function isConsentRequest(value: unknown): value is ConsentRequest {
  return (
    isObject(value) &&
    value !== null &&
    isString(value.clientName) &&
    (value.clientIdHost === undefined || isString(value.clientIdHost)) &&
    isString(value.redirectHost) &&
    isScope(value.requestedScope) &&
    Array.isArray(value.workspaces) &&
    value.workspaces.every(isWorkspace)
  );
}

function isConsentAnswer(value: unknown): value is ConsentAnswer {
  return isObject(value) && value !== null && isString(value.redirectTo);
}

const { t } = useI18n();
const route = useDmsRoute();
const { $authFetch } = useAuthFetch();
const { presentError } = useApiErrorPresenter();

const requestId = computed(() => {
  const value = route.query[REQUEST_PARAM];
  return isString(value) && value !== "" ? value : null;
});
const requestUrl = computed(() =>
  requestId.value ? `${CONSENT_ENDPOINT}/requests/${requestId.value}` : null,
);

const consent = useApiData<ConsentRequest | null>(() => requestUrl.value, {
  transform: (body) => (isConsentRequest(body) ? body : null),
});
const request = computed(() => consent.data.value ?? null);
const isLoading = computed(
  () => !!requestUrl.value && consent.status.value === "pending",
);
const hasLoadError = computed(
  () =>
    !request.value &&
    !!consent.error.value &&
    !readFetchNotFound(consent.error.value),
);
const retryActions = computed(() => [
  {
    label: t("dms.table.load_error_retry"),
    icon: "i-ph-arrows-clockwise",
    color: "neutral" as const,
    variant: "outline" as const,
    onClick: () => void consent.refresh(),
  },
]);
const isGone = computed(
  () => !requestUrl.value || (!isLoading.value && !request.value),
);

const tenantId = ref<string | undefined>();
const scope = ref<AgentScope>("read");
const answering = ref<"approve" | "deny" | null>(null);
/** The answer handed to an application, which leaves this page on screen. */
const answered = ref<"approve" | "deny" | null>(null);

watch(
  request,
  (loaded) => {
    if (!loaded || tenantId.value) return;
    tenantId.value = loaded.workspaces[0]?.tenantId;
  },
  { immediate: true },
);

const workspace = computed(() =>
  request.value?.workspaces.find((entry) => entry.tenantId === tenantId.value),
);
const workspaceItems = computed(() =>
  (request.value?.workspaces ?? []).map((entry) => ({
    label: entry.name,
    value: entry.tenantId,
  })),
);
const scopeItems = computed(() => {
  const items = [
    {
      value: "read",
      label: t("page.settings.agent_consent.scope.read"),
      description: t("page.settings.agent_consent.scope.read_description"),
    },
  ];
  if (workspace.value?.mayWrite) {
    items.push({
      value: "read-write",
      label: t("page.settings.agent_consent.scope.read_write"),
      description: t(
        "page.settings.agent_consent.scope.read_write_description",
      ),
    });
  }
  return items;
});

watch(workspace, (selected) => {
  if (!selected?.mayWrite) scope.value = "read";
});

function onScopeChange(value: unknown): void {
  if (isScope(value)) scope.value = value;
}

async function answer(kind: "approve" | "deny"): Promise<void> {
  if (!requestUrl.value) return;
  answering.value = kind;
  try {
    const body =
      kind === "approve"
        ? { tenantId: tenantId.value, scope: scope.value }
        : undefined;
    const response = await $authFetch(`${requestUrl.value}/${kind}`, {
      method: "POST",
      body,
    });
    if (!isConsentAnswer(response)) return;
    window.location.assign(response.redirectTo);
    if (!WEB_ADDRESS.test(response.redirectTo)) answered.value = kind;
  } catch (error) {
    answering.value = null;
    presentError(error, {
      fallbackKey: "page.settings.agent_consent.error.answer",
    });
  }
}
</script>

<template>
  <DmsSectionPanel
    title="$page.settings.agent_consent.panel_title"
    description="$page.settings.agent_consent.panel_description"
  >
    <div v-if="isLoading" class="grid gap-3 px-4.5 py-4">
      <USkeleton class="h-10 w-full" :aria-label="t('dms.a11y.loading')" />
      <USkeleton class="h-24 w-full" :aria-label="t('dms.a11y.loading')" />
    </div>
    <DmsEmptyState
      v-else-if="answered"
      :icon="answered === 'approve' ? 'i-ph-check-circle' : 'i-ph-prohibit'"
      :title="t(`page.settings.agent_consent.answered.${answered}`)"
      :description="
        t('page.settings.agent_consent.answered.description', {
          client: request?.clientName ?? '',
        })
      "
      size="sm"
    />
    <DmsEmptyState
      v-else-if="hasLoadError"
      variant="error"
      :title="t('dms.table.load_error_title')"
      :actions="retryActions"
      size="sm"
    />
    <DmsEmptyState
      v-else-if="isGone || !request"
      icon="i-ph-link-break"
      :title="t('page.settings.agent_consent.gone_title')"
      :description="t('page.settings.agent_consent.gone_description')"
      size="sm"
    />
    <DmsEmptyState
      v-else-if="!request.workspaces.length"
      icon="i-ph-buildings"
      :title="t('page.settings.agent_consent.no_workspace')"
      size="sm"
    />
    <div v-else class="grid gap-5 px-4.5 py-4">
      <div class="flex items-start gap-3">
        <DmsIconWell icon="i-ph-robot" tone="primary" size="xl" />
        <div class="grid gap-1">
          <p
            class="text-highlighted flex items-center gap-2 text-base font-semibold"
          >
            <span data-testid="agent-consent-client">
              {{ request.clientName }}
            </span>
            <UBadge
              color="warning"
              variant="subtle"
              size="sm"
              icon="i-ph-seal-question"
              :label="t('page.settings.agent_consent.unverified')"
            />
          </p>
          <p
            v-if="request.clientIdHost"
            class="text-muted text-sm"
            data-testid="agent-consent-client-host"
          >
            {{
              t("page.settings.agent_consent.client_host", {
                host: request.clientIdHost,
              })
            }}
          </p>
          <p class="text-muted text-sm">
            {{ t("page.settings.agent_consent.wants_access") }}
          </p>
          <p class="text-muted text-sm">
            {{
              t("page.settings.agent_consent.redirect_host", {
                host: request.redirectHost,
              })
            }}
          </p>
        </div>
      </div>

      <UFormField
        :label="t('page.settings.agent_consent.workspace')"
        name="tenantId"
      >
        <USelect
          v-model="tenantId"
          class="w-full"
          :items="workspaceItems"
          data-testid="agent-consent-workspace"
        />
      </UFormField>

      <UFormField
        :label="t('page.settings.agent_consent.scope.label')"
        name="scope"
      >
        <URadioGroup
          :model-value="scope"
          :items="scopeItems"
          data-testid="agent-consent-scope"
          @update:model-value="onScopeChange"
        />
      </UFormField>

      <p class="text-muted text-xs">
        {{ t("page.settings.agent_consent.revoke_hint") }}
      </p>

      <div class="flex justify-end gap-2">
        <UButton
          color="neutral"
          variant="outline"
          :label="t('page.settings.agent_consent.deny')"
          :loading="answering === 'deny'"
          :disabled="answering !== null"
          data-testid="agent-consent-deny"
          @click="answer('deny')"
        />
        <UButton
          color="primary"
          icon="i-ph-check"
          :label="t('page.settings.agent_consent.approve')"
          :loading="answering === 'approve'"
          :disabled="answering !== null || !tenantId"
          data-testid="agent-consent-approve"
          @click="answer('approve')"
        />
      </div>
    </div>
  </DmsSectionPanel>
</template>
