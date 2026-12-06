<script setup lang="ts">
import { computed } from "vue";
import { formatActivityTime } from "../activity-feed/activityFeedDays";
import { groupVersionsByDay } from "../../utils/mockupVersionDays";
import type {
  MockupVersionAuthor,
  MockupVersionListEntry,
} from "../../utils/mockupVersions";

/**
 * The right-hand panel of a mockup's versions, newest first and grouped by
 * day along a timeline: what each changed, by whom and when, how many pages
 * it added, changed and removed, and how many comments were pinned on it.
 * Preview shows a version read-only in the canvas; Restore asks to write it
 * back. The newest one is the mockup as it is, so it offers neither.
 */
const props = defineProps<{
  versions: readonly MockupVersionListEntry[];
  /** The number of the version the canvas previews. */
  previewing?: number;
  isLoading: boolean;
  hasFailed: boolean;
}>();
const emit = defineEmits<{
  preview: [seq: number];
  restore: [seq: number];
  close: [];
}>();

const AUTHOR_KEYS: Record<MockupVersionAuthor, string> = {
  ai: "dms.mockup.history_by_ai",
  you: "dms.mockup.history_by_you",
  disk: "dms.mockup.history_by_disk",
};

const COUNT_KINDS = [
  { kind: "added", tone: "text-success", key: "history_pages_added" },
  { kind: "changed", tone: "text-warning", key: "history_pages_changed" },
  { kind: "removed", tone: "text-error", key: "history_pages_removed" },
] as const;

const { t, locale } = useI18n();
const newest = computed(() => props.versions[0]?.seq);
const days = computed(() =>
  groupVersionsByDay(props.versions, locale.value, {
    today: t("dms.mockup.history_today"),
    yesterday: t("dms.mockup.history_yesterday"),
  }),
);

function commentsLabel(count: number): string {
  return t("dms.mockup.history_comments", { count }, count);
}

function pageCounts(version: MockupVersionListEntry) {
  return COUNT_KINDS.flatMap(({ kind, tone, key }) => {
    const count = version.pages?.[kind] ?? 0;
    return count > 0
      ? [{ kind, tone, label: t(`dms.mockup.${key}`, { count }, count) }]
      : [];
  });
}
</script>

<template>
  <aside
    class="border-default bg-default flex min-h-0 flex-col border-s"
    :aria-label="t('dms.mockup.history')"
    data-dms-mockup-history-panel
  >
    <header class="border-default flex items-center gap-2 border-b px-3 py-2">
      <h2 class="text-highlighted flex-1 text-sm font-semibold">
        {{ t("dms.mockup.history") }}
      </h2>
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-x"
        :aria-label="t('dms.mockup.history_close')"
        data-dms-mockup-history-close
        @click="emit('close')"
      />
    </header>
    <p
      v-if="hasFailed"
      class="text-error px-3 py-2 text-xs"
      role="alert"
      data-dms-mockup-history-failed
    >
      {{ t("dms.mockup.history_failed") }}
    </p>
    <p
      v-else-if="!versions.length && !isLoading"
      class="text-muted px-3 py-2 text-xs"
      data-dms-mockup-history-empty
    >
      {{ t("dms.mockup.history_empty") }}
    </p>
    <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
      <section
        v-for="day in days"
        :key="day.key"
        class="text-xs"
        data-dms-mockup-history-day
      >
        <h3
          v-if="day.title"
          class="text-muted mt-3 mb-1.5 text-[11px] tracking-wide uppercase"
        >
          {{ day.title }}
        </h3>
        <ul data-dms-mockup-versions>
          <li
            v-for="version in day.versions"
            :key="version.seq"
            class="relative flex gap-2.5 pb-3.5 before:absolute before:start-[5px] before:top-3.5 before:bottom-0 before:w-px before:bg-[var(--ui-border-accented)] last:before:hidden"
            :data-dms-mockup-version="version.seq"
            :data-dms-mockup-version-previewing="
              version.seq === previewing || undefined
            "
          >
            <span
              class="mt-0.5 size-[11px] flex-none rounded-full border-[1.5px]"
              :class="
                version.seq === newest
                  ? 'border-info bg-info ring-info/25 ring-[3px]'
                  : version.seq === previewing
                    ? 'border-primary bg-primary/30'
                    : 'bg-default border-[var(--ui-text-muted)]'
              "
              aria-hidden="true"
              :data-dms-mockup-version-dot="
                version.seq === newest ? 'current' : undefined
              "
            />
            <div class="min-w-0 flex-1">
              <p
                class="text-default line-clamp-3 font-medium"
                data-dms-mockup-version-summary
              >
                {{ version.summary }}
              </p>
              <p
                class="text-muted mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px]"
              >
                <span>{{ t(AUTHOR_KEYS[version.by]) }}</span>
                <span aria-hidden="true">·</span>
                <time :datetime="version.at">
                  {{ formatActivityTime(version.at, locale) }}
                </time>
                <span v-if="version.seq === newest" class="text-info">
                  · {{ t("dms.mockup.history_current") }}
                </span>
                <span
                  v-if="version.comments"
                  class="ms-auto flex items-center gap-1"
                  :title="commentsLabel(version.comments)"
                  :data-dms-mockup-version-comments="version.comments"
                >
                  <UIcon
                    name="i-ph-chat-circle-dots"
                    class="size-3.5"
                    aria-hidden="true"
                  />
                  <span aria-hidden="true">{{ version.comments }}</span>
                  <span class="sr-only">
                    {{ commentsLabel(version.comments) }}
                  </span>
                </span>
              </p>
              <p
                v-if="pageCounts(version).length"
                class="mt-0.5 flex flex-wrap gap-x-2 text-[11px]"
                data-dms-mockup-version-counts
              >
                <span
                  v-for="count in pageCounts(version)"
                  :key="count.kind"
                  :class="count.tone"
                  :data-dms-mockup-version-count="count.kind"
                >
                  {{ count.label }}
                </span>
              </p>
              <div v-if="version.seq !== newest" class="mt-1.5 flex gap-1.5">
                <UButton
                  size="xs"
                  :color="version.seq === previewing ? 'primary' : 'neutral'"
                  :variant="version.seq === previewing ? 'soft' : 'outline'"
                  icon="i-ph-eye"
                  :aria-pressed="version.seq === previewing"
                  :data-dms-mockup-version-preview="version.seq"
                  @click="emit('preview', version.seq)"
                >
                  {{ t("dms.mockup.history_preview") }}
                </UButton>
                <UButton
                  size="xs"
                  color="neutral"
                  variant="outline"
                  icon="i-ph-arrow-u-up-left"
                  :data-dms-mockup-version-restore="version.seq"
                  @click="emit('restore', version.seq)"
                >
                  {{ t("dms.mockup.history_restore") }}
                </UButton>
              </div>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </aside>
</template>
