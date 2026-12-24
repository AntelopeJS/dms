<script setup lang="ts">
import { computed } from "vue";
import { useMockupBuiltText } from "../../composables/block-preview/useMockupBuiltText";
import {
  BUILT_STATUS_LOOK,
  BUILT_TIP_UI,
  type MockupPageBuild,
} from "../../utils/mockupBuilt";

/**
 * The build status of the open page, in the top bar: its icon and its label,
 * which runs Sync from build on a click. A page that differs from its built
 * page offers the sync; one that matches stays clickable; one with no built
 * page, or whose built page cannot be read, is disabled, and takes the focus
 * all the same, so its tooltip opens with the keyboard.
 */
const props = defineProps<{
  build: MockupPageBuild;
  /** This page is being synced. */
  isSyncing: boolean;
  /** Another page is being synced: the button waits. */
  isBusy: boolean;
}>();

const emit = defineEmits<{ sync: [] }>();

const VERSION_LENGTH = 8;

const { t, locale } = useI18n();

const { labelOf, hintOf } = useMockupBuiltText();

const status = computed(() => props.build.status);
const look = computed(() => BUILT_STATUS_LOOK[status.value]);
const statusLabel = computed(() => labelOf(status.value));
const isActionable = computed(
  () => status.value !== "to_create" && status.value !== "unreachable",
);
/** The page differs and can be synced: the label ends with "· Sync" from the bar's wide breakpoint, and the button always names it. */
const offersSync = computed(
  () => isActionable.value && status.value !== "matches" && !props.isSyncing,
);
const hint = computed(() => {
  const { relation } = props.build;
  const version = relation?.current?.slice(0, VERSION_LENGTH);
  if (status.value !== "matches" || version === undefined) {
    return hintOf(props.build);
  }
  const recordedAt = relation?.recordedAt;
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
  <UTooltip :text="hint" :ui="BUILT_TIP_UI">
    <span
      class="inline-flex"
      :tabindex="isActionable ? undefined : 0"
      :data-dms-mockup-sync-blocked="build.relation?.unreadable?.reason"
    >
      <UButton
        size="sm"
        color="neutral"
        variant="ghost"
        :trailing-icon="offersSync ? 'i-ph-arrows-clockwise' : undefined"
        :loading="isSyncing"
        :disabled="!isActionable || isSyncing || isBusy"
        :class="{ 'disabled:opacity-100': !isActionable }"
        :aria-label="
          offersSync
            ? t('dms.mockup.built_status_sync', { status: statusLabel })
            : undefined
        "
        :data-dms-mockup-built-status="status"
        data-dms-mockup-sync-build
        @click="emit('sync')"
      >
        <UIcon :name="look.icon" class="size-3.5" :class="look.text" />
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
