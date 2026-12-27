<script setup lang="ts">
import { ownValue } from "#dms-core/app/utils/own-value";
import { isBoolean, isObject, isString } from "#dms-core/app/utils/type-check";
import { monoBadge } from "#dms-ui/app/entries/utils/atoms";
import DmsModalEscHint from "#dms-ui/app/entries/components/modal/ModalEscHint";
import { useSecurityFormat } from "../../../../composables/settings/security/useSecurityFormat";
import {
  SECURITY_ENDPOINT,
  useSecurityOverview,
} from "../../../../composables/settings/security/useSecurityOverview";
import {
  type SessionHandoff,
  useSessionHandoff,
} from "../../../../composables/security/useSessionHandoff";

/** A session as the list shows it; the details it can do without are optional. */
interface SessionInfo {
  _id: string;
  browser?: string | null;
  os?: string | null;
  ip?: string | null;
  deviceType?: string | null;
  location?: string | null;
  createdAt?: string | null;
  lastActiveAt: string;
  isCurrent: boolean;
}

const SESSION_DETAIL_FIELDS = [
  "browser",
  "os",
  "ip",
  "deviceType",
  "location",
  "createdAt",
] as const satisfies readonly (keyof SessionInfo)[];

function isSessionInfo(value: unknown): value is SessionInfo {
  return (
    value !== null &&
    isObject(value) &&
    isString(value._id) &&
    isString(value.lastActiveAt) &&
    isBoolean(value.isCurrent) &&
    SESSION_DETAIL_FIELDS.every(
      (field) => value[field] == null || isString(value[field]),
    )
  );
}

/** The sessions, and when they were read: what "active 5 minutes ago" counts from. */
interface SessionsRead {
  sessions: SessionInfo[];
  readAt: number;
}

interface SessionsRevokedResponse {
  count: number;
  sessionHandoff?: SessionHandoff;
}

const SESSIONS_URL = `${SECURITY_ENDPOINT}/sessions`;
const OTHER_SESSIONS_URL = `${SECURITY_ENDPOINT}/other-sessions`;
const SKELETON_COUNT = 3;

const BROWSER_VERSION = /\s+[\d.]+$/;
const DEFAULT_DEVICE_ICON = "i-ph-desktop";
const DEVICE_ICONS: Readonly<
  Partial<Record<NonNullable<SessionInfo["deviceType"]>, string>>
> = {
  desktop: "i-ph-desktop",
  mobile: "i-ph-device-mobile",
  tablet: "i-ph-device-tablet",
};

const { t } = useI18n();
const toast = useToast();
const { presentError } = useApiErrorPresenter();
const { $authFetch } = useAuthFetch();
const adoptSessionHandoff = useSessionHandoff();
const { overview, refresh: refreshOverview } = useSecurityOverview();
const { formatDate, formatRelative } = useSecurityFormat();

const list = useApiData<SessionsRead>(SESSIONS_URL, {
  transform: (sessions) => ({
    sessions: Array.isArray(sessions) ? sessions.filter(isSessionInfo) : [],
    readAt: Date.now(),
  }),
});
const sessions = computed(() => list.data.value?.sessions ?? []);
const readAt = computed(() => list.data.value?.readAt);

const hasLoadError = computed(
  () =>
    !list.data.value && !!list.error.value && list.status.value !== "pending",
);
const isLoading = computed(() => !list.data.value && !hasLoadError.value);
const revokingId = ref<string | null>(null);
const isConfirmOpen = ref(false);
const isSigningOutOthers = ref(false);

const otherSessions = computed(() =>
  sessions.value.filter((session) => !session.isCurrent),
);

const deviceIcon = (session: SessionInfo): string =>
  (session.deviceType
    ? ownValue(DEVICE_ICONS, session.deviceType)
    : undefined) ?? DEFAULT_DEVICE_ICON;

const sessionName = (session: SessionInfo): string =>
  t("page.settings.security.sessions.device_name", {
    browser:
      (session.browser ?? "").replace(BROWSER_VERSION, "") ||
      t("page.settings.security.sessions.unknown"),
    os: session.os || t("page.settings.security.sessions.unknown"),
  });

const sessionPlace = (session: SessionInfo): string =>
  session.location || t("page.settings.sessions.unknown_location");

const fetchSessions = (): Promise<void> => list.refresh({ dedupe: "defer" });

async function revoke(session: SessionInfo): Promise<void> {
  revokingId.value = session._id;
  try {
    await $authFetch(`${SESSIONS_URL}/${session._id}`, { method: "DELETE" });
    if (list.data.value)
      list.data.value = {
        ...list.data.value,
        sessions: sessions.value.filter((entry) => entry._id !== session._id),
      };
    toast.add({ title: t("page.settings.sessions.revoked"), color: "success" });
    await refreshOverview();
  } catch (error) {
    presentError(error, {
      fallbackKey: "page.settings.sessions.revoke_error",
    });
  } finally {
    revokingId.value = null;
  }
}

async function signOutOthers(): Promise<void> {
  isSigningOutOthers.value = true;
  try {
    const response = await $authFetch<SessionsRevokedResponse>(
      OTHER_SESSIONS_URL,
      { method: "DELETE" },
    );
    isConfirmOpen.value = false;
    toast.add({
      title: t(
        "page.settings.security.sessions.signed_out_others",
        { count: response.count },
        response.count,
      ),
      color: "success",
    });
    await adoptSessionHandoff(response.sessionHandoff).catch((error) =>
      presentError(error, { fallbackKey: "error.session_expired" }),
    );
    await Promise.all([fetchSessions(), refreshOverview()]);
  } catch (error) {
    presentError(error, {
      fallbackKey: "page.settings.sessions.revoke_all_error",
    });
  } finally {
    isSigningOutOthers.value = false;
  }
}

watch(
  () => overview.value?.activeSessions,
  (count, previous) => {
    if (previous !== undefined && count !== sessions.value.length) {
      void fetchSessions();
    }
  },
);

const retryActions = computed(() => [
  {
    label: t("dms.table.load_error_retry"),
    icon: "i-ph-arrows-clockwise",
    color: "neutral" as const,
    variant: "outline" as const,
    onClick: () => void fetchSessions(),
  },
]);

const ipBadge = monoBadge("chip", "bg-elevated text-toned text-xs font-medium");
</script>

<template>
  <DmsSectionPanel
    id="sessions"
    class="scroll-mt-6"
    title="$page.settings.sessions.title"
    description="$page.settings.security.sessions.description"
  >
    <template v-if="!isLoading && !hasLoadError" #badge>
      <span class="text-muted font-label text-xs font-medium tabular-nums">
        {{
          t(
            "page.settings.security.sessions_active",
            { count: sessions.length },
            sessions.length,
          )
        }}
      </span>
    </template>
    <template v-if="otherSessions.length" #trail>
      <UButton
        color="error"
        variant="outline"
        size="sm"
        icon="i-ph-sign-out"
        :label="t('page.settings.security.sessions.sign_out_others')"
        @click="isConfirmOpen = true"
      />
    </template>

    <div v-if="isLoading" class="grid gap-3 px-4.5 py-4">
      <USkeleton
        v-for="index in SKELETON_COUNT"
        :key="index"
        :aria-label="t('dms.a11y.loading')"
        class="h-10 w-full"
      />
    </div>
    <DmsEmptyState
      v-else-if="hasLoadError"
      variant="error"
      :title="t('dms.table.load_error_title')"
      :actions="retryActions"
      size="sm"
    />
    <DmsEmptyState
      v-else-if="!sessions.length"
      icon="i-ph-devices"
      :title="t('page.settings.sessions.empty')"
      size="sm"
    />
    <template v-else>
      <DmsListRow
        v-for="session in sessions"
        :key="session._id"
        :icon="deviceIcon(session)"
        :tone="session.isCurrent ? 'primary' : 'muted'"
        :current="session.isCurrent"
      >
        {{ sessionName(session) }}
        <UBadge
          v-if="session.isCurrent"
          color="success"
          variant="subtle"
          size="sm"
          :label="t('page.settings.security.sessions.this_device')"
        />
        <template #meta>
          <span>{{ sessionPlace(session) }}</span>
          <span v-if="session.ip">
            <span v-bind="ipBadge">
              {{ session.ip }}
            </span>
          </span>
          <span v-if="session.isCurrent">
            <DmsStatusPill
              tone="success"
              variant="text"
              :label="t('page.settings.security.sessions.active_now')"
            />
          </span>
          <span v-else>
            {{
              t("page.settings.security.sessions.active_ago", {
                time: formatRelative(session.lastActiveAt, readAt),
              })
            }}
          </span>
        </template>
        <template #trailing>
          <span v-if="session.isCurrent" class="text-muted text-xs">
            {{
              t("page.settings.security.sessions.signed_in", {
                date: session.createdAt ? formatDate(session.createdAt) : "",
              })
            }}
          </span>
          <UButton
            v-else
            color="neutral"
            variant="outline"
            size="sm"
            icon="i-ph-sign-out"
            :loading="revokingId === session._id"
            :label="t('page.settings.security.sessions.sign_out')"
            :aria-label="
              t('page.settings.security.sessions.sign_out_named', {
                name: sessionName(session),
                place: sessionPlace(session),
              })
            "
            @click="revoke(session)"
          />
        </template>
      </DmsListRow>
    </template>

    <UModal v-model:open="isConfirmOpen" :ui="{ content: 'max-w-md' }">
      <template #header>
        <div class="flex items-start gap-3">
          <DmsIconWell icon="i-ph-sign-out" tone="error" size="xl" />
          <h3 class="text-highlighted pt-2 text-base font-semibold">
            {{
              t(
                "page.settings.security.sessions.confirm_title",
                { count: otherSessions.length },
                otherSessions.length,
              )
            }}
          </h3>
        </div>
      </template>
      <template #body>
        <p class="text-muted text-sm">
          {{ t("page.settings.security.sessions.confirm_description") }}
        </p>
        <ul
          class="border-default border-thin mt-3.5 rounded-md bg-(--dms-bg-muted) px-3 py-0.5"
        >
          <li
            v-for="session in sessions"
            :key="session._id"
            class="text-toned border-muted border-t-thin flex items-center gap-2.5 py-2 text-sm first:border-t-0"
          >
            <UIcon
              :name="deviceIcon(session)"
              class="text-dimmed size-4 shrink-0"
            />
            <span class="min-w-0">
              {{ sessionName(session) }}
              <template v-if="session.isCurrent">
                · {{ t("page.settings.security.sessions.this_device_lower") }}
              </template>
              <small class="text-dimmed block text-xs">
                {{ sessionPlace(session) }} ·
                {{
                  session.isCurrent
                    ? t("page.settings.security.sessions.active_now_lower")
                    : formatRelative(session.lastActiveAt, readAt)
                }}
              </small>
            </span>
            <span
              class="text-2xs font-label ms-auto font-medium whitespace-nowrap"
              :class="session.isCurrent ? 'text-success' : 'text-error'"
            >
              {{
                session.isCurrent
                  ? t("page.settings.security.sessions.stays_signed_in")
                  : t("page.settings.security.sessions.will_sign_out")
              }}
            </span>
          </li>
        </ul>
      </template>
      <template #footer>
        <div class="flex w-full items-center justify-end gap-2">
          <DmsModalEscHint
            class="max-sm:hidden"
            :label="t('page.settings.security.esc_to_cancel')"
          />
          <UButton
            color="neutral"
            variant="outline"
            :label="t('page.settings.security.cancel')"
            @click="isConfirmOpen = false"
          />
          <UButton
            color="error"
            :loading="isSigningOutOthers"
            :label="
              t(
                'page.settings.security.sessions.confirm_submit',
                { count: otherSessions.length },
                otherSessions.length,
              )
            "
            @click="signOutOthers"
          />
        </div>
      </template>
    </UModal>
  </DmsSectionPanel>
</template>
