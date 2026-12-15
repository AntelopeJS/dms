<script setup lang="ts">
import { computed } from "vue";
import {
  BUILT_STATUS_TONE,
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

const { t } = useI18n();

const status = computed(() => builtStatus(props.relation));
const blocked = computed(() => syncBlockedKey(props.relation));
const statusLabel = computed(() =>
  t(`dms.mockup.built_status_${status.value}`),
);
const isActionable = computed(() => blocked.value === undefined);
const label = computed(() => {
  if (props.isSyncing) return t("dms.mockup.built_status_syncing");
  return status.value === "matches" || !isActionable.value
    ? statusLabel.value
    : t("dms.mockup.built_status_sync", { status: statusLabel.value });
});
const hint = computed(() => {
  if (blocked.value !== undefined) return t(`dms.mockup.${blocked.value}`);
  const cause = builtDifferenceKey(props.relation);
  if (cause !== undefined) return t(`dms.mockup.${cause}`);
  const version = props.relation.current?.slice(0, VERSION_LENGTH);
  return version === undefined
    ? statusLabel.value
    : t("dms.mockup.built_status_matches_hint", { version });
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
        :trailing-icon="
          isActionable && status !== 'matches'
            ? 'i-ph-arrows-clockwise'
            : undefined
        "
        :loading="isSyncing"
        :disabled="!isActionable || isSyncing || isBusy"
        :data-dms-mockup-built-status="status"
        data-dms-mockup-sync-build
        @click="emit('sync')"
      >
        <span
          class="size-2 shrink-0 rounded-full"
          :class="BUILT_STATUS_TONE[status].dot"
          aria-hidden="true"
        />
        {{ label }}
      </UButton>
    </span>
  </UTooltip>
</template>
