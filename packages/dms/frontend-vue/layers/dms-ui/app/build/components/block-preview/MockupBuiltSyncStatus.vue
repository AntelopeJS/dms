<script setup lang="ts">
import { computed } from "vue";
import {
  BUILT_STATUS_DOT,
  builtDifferenceKey,
  builtStatus,
  type MockupBuiltRelation,
  syncBlockedKey,
} from "../../utils/mockupBuilt";

/**
 * The open page against the page the app built, in the top bar: a coloured
 * dot and what stands, which runs Sync from build on a click. A page that
 * differs from its built page says so and offers the sync; one that matches
 * stays clickable; one whose built page cannot be read is disabled, its
 * reason in the tooltip.
 */
const props = defineProps<{
  relation: MockupBuiltRelation;
  /** This page is being synced. */
  isSyncing: boolean;
  /** Another page is being synced: the button waits. */
  isBusy: boolean;
}>();

const emit = defineEmits<{ sync: [] }>();

const VERSION_LENGTH = 8;

const { t, locale } = useI18n();

const status = computed(() => builtStatus(props.relation));
const blocked = computed(() => syncBlockedKey(props.relation));
const statusLabel = computed(() =>
  t(`dms.mockup.built_status_${status.value}`),
);
const isActionable = computed(() => blocked.value === undefined);
/** The page differs and can be synced: the label ends with "· Sync" from the bar's wide breakpoint, and the button always names it. */
const offersSync = computed(
  () => isActionable.value && status.value !== "matches" && !props.isSyncing,
);
const hint = computed(() => {
  if (blocked.value !== undefined) return t(`dms.mockup.${blocked.value}`);
  const cause = builtDifferenceKey(props.relation);
  if (cause !== undefined) return t(`dms.mockup.${cause}`);
  const version = props.relation.current?.slice(0, VERSION_LENGTH);
  if (version === undefined) return statusLabel.value;
  const { recordedAt } = props.relation;
  const recordedOn =
    recordedAt === undefined ? undefined : new Date(recordedAt);
  return recordedOn === undefined || Number.isNaN(recordedOn.getTime())
    ? t("dms.mockup.built_status_matches_hint", { version })
    : t("dms.mockup.built_status_matches_hint_dated", {
        version,
        date: new Intl.DateTimeFormat(locale.value, {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(recordedOn),
      });
});
</script>

<template>
  <UTooltip :text="hint">
    <span
      class="inline-flex"
      :data-dms-mockup-sync-blocked="relation.unreadable?.reason"
    >
      <UButton
        size="sm"
        color="neutral"
        variant="ghost"
        :trailing-icon="offersSync ? 'i-ph-arrows-clockwise' : undefined"
        :loading="isSyncing"
        :disabled="!isActionable || isSyncing || isBusy"
        :aria-label="
          offersSync
            ? t('dms.mockup.built_status_sync', { status: statusLabel })
            : undefined
        "
        :data-dms-mockup-built-status="status"
        data-dms-mockup-sync-build
        @click="emit('sync')"
      >
        <span
          class="rounded-pill size-2 shrink-0"
          :class="BUILT_STATUS_DOT[status]"
          aria-hidden="true"
        />
        <template v-if="isSyncing">
          {{ t("dms.mockup.built_status_syncing") }}
        </template>
        <span v-else>
          {{ statusLabel }}
          <span v-if="offersSync" class="hidden xl:inline">
            · {{ t("dms.mockup.built_status_sync_action") }}
          </span>
        </span>
      </UButton>
    </span>
  </UTooltip>
</template>
