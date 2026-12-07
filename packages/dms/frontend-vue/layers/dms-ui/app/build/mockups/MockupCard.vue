<script setup lang="ts">
import { computed } from "vue";
import { formatRelativeTime } from "#dms-core/app/utils/formatter";
import type { MockupSource, MockupSummary } from "../utils/mockup";
import { badgeOf, stageOf } from "../utils/mockupCard";
import MockupThumbnail from "./MockupThumbnail.vue";

/**
 * One mockup of the Mockups page, laid out as a template card of the mailing
 * module: the stored image of its first page (an icon when it has none), its
 * stage over the image, its title with a menu to open, rename, copy or delete
 * it, where it came from, its open comments, and when it last changed. The
 * whole card opens the viewer, and a built mockup lists the real pages it
 * made, each a link of its own. Each of them that a mockup page links to also
 * offers Sync from build, in the warning tone once the built page changed.
 */
const props = defineProps<{
  mockup: MockupSummary;
  /** The path of the built page being synced into its mockup, while it is. */
  resyncing?: string;
}>();

const emit = defineEmits<{
  open: [];
  rename: [];
  duplicate: [];
  delete: [];
  resync: [path: string];
}>();

const VIEWER_PATH = "/mockup";
const META_SEPARATOR = " · ";
const SOURCE_KEYS: Record<MockupSource, string> = {
  chat: "dms.mockup.source_chat",
  "claude-code": "dms.mockup.source_claude_code",
  codex: "dms.mockup.source_codex",
};

const { t, locale } = useI18n();

const badge = computed(() => badgeOf(stageOf(props.mockup)));
const statusLabel = computed(() =>
  t(`dms.mockup.${badge.value.key}`, badge.value.params ?? {}),
);
const label = computed(() => props.mockup.title || props.mockup.name);
const viewerLink = computed(
  () => `${VIEWER_PATH}?name=${encodeURIComponent(props.mockup.name)}`,
);
const updated = computed(() =>
  t("dms.mockup.card_updated", {
    time: formatRelativeTime(props.mockup.updatedAt, t, locale.value),
  }),
);
const updatedExact = computed(() =>
  new Date(props.mockup.updatedAt).toLocaleString(locale.value),
);
const meta = computed(() => {
  const { pages, source } = props.mockup;
  const parts = [t("dms.mockup.card_pages", { count: pages }, pages)];
  if (source) {
    parts.push(t("dms.mockup.card_source", { source: t(SOURCE_KEYS[source]) }));
  }
  return parts.join(META_SEPARATOR);
});

const menu = computed(() => [
  [
    {
      label: t("dms.mockup.card_open"),
      icon: "i-lucide-external-link",
      onSelect: () => emit("open"),
    },
  ],
  [
    {
      label: t("dms.mockup.card_rename"),
      icon: "i-lucide-pencil",
      onSelect: () => emit("rename"),
    },
    {
      label: t("dms.mockup.card_duplicate"),
      icon: "i-lucide-copy",
      onSelect: () => emit("duplicate"),
    },
  ],
  [
    {
      label: t("dms.mockup.remove"),
      icon: "i-lucide-trash-2",
      color: "error" as const,
      onSelect: () => emit("delete"),
    },
  ],
]);
</script>

<template>
  <DmsCardPanel
    as="li"
    :padded="false"
    interactive
    class="focus-within:outline-primary relative flex flex-col overflow-hidden focus-within:outline-2"
    :data-dms-mockup-card="mockup.name"
  >
    <div class="relative">
      <MockupThumbnail :name="mockup.name" :captured-at="mockup.capturedAt" />
      <span
        class="bg-default pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-full"
      >
        <DmsStatusPill
          :tone="badge.color"
          :label="statusLabel"
          size="sm"
          data-dms-mockup-status
        />
      </span>
      <UBadge
        v-if="mockup.openComments > 0"
        color="primary"
        variant="subtle"
        size="sm"
        icon="i-lucide-message-square"
        class="pointer-events-none absolute top-2.5 right-2.5 z-10"
        data-dms-mockup-comments
      >
        {{
          t(
            "dms.mockup.card_comments",
            { count: mockup.openComments },
            mockup.openComments,
          )
        }}
      </UBadge>
    </div>
    <div
      class="border-default flex flex-1 flex-col gap-1.5 border-t px-3.5 pt-3 pb-3"
    >
      <div class="flex min-w-0 items-center gap-2">
        <h3
          class="text-highlighted min-w-0 flex-1 truncate text-sm font-semibold"
          :title="label"
        >
          <DmsLink
            :to="viewerLink"
            class="outline-none after:absolute after:inset-0"
            data-dms-mockup-open
          >
            {{ label }}
          </DmsLink>
        </h3>
        <UDropdownMenu :items="menu" :content="{ align: 'end' }">
          <UButton
            icon="i-lucide-ellipsis"
            color="neutral"
            variant="ghost"
            size="xs"
            square
            class="relative shrink-0"
            :aria-label="t('dms.mockup.card_actions', { name: label })"
            data-dms-mockup-menu
          />
        </UDropdownMenu>
      </div>
      <p class="text-dimmed truncate font-mono text-xs" data-dms-mockup-meta>
        {{ meta }}
      </p>
      <p
        v-if="mockup.unreadable"
        class="text-warning line-clamp-2 text-xs"
        :title="mockup.unreadable"
        data-dms-mockup-unreadable
      >
        {{ mockup.unreadable }}
      </p>
      <ul
        v-if="mockup.status === 'built'"
        class="flex flex-wrap gap-x-3 gap-y-1"
        :aria-label="t('dms.mockup.built_pages')"
      >
        <li
          v-for="page in mockup.builtPages"
          :key="page.path"
          class="flex items-center gap-1"
        >
          <DmsLink
            :to="page.path"
            class="text-primary relative text-xs hover:underline"
            data-dms-mockup-page
          >
            {{ page.title }}
          </DmsLink>
          <UButton
            v-if="page.pageId"
            :color="page.changed ? 'warning' : 'neutral'"
            variant="link"
            size="xs"
            class="relative font-normal"
            :disabled="resyncing !== undefined"
            :title="t('dms.mockup.resync_hint')"
            data-dms-mockup-resync
            @click="emit('resync', page.path)"
          >
            {{ t("dms.mockup.resync") }}
          </UButton>
        </li>
      </ul>
      <div
        class="border-default text-muted mt-auto flex items-center gap-3 border-t pt-2 font-mono text-xs"
      >
        <time
          class="truncate"
          :datetime="mockup.updatedAt"
          :title="updatedExact"
          data-dms-mockup-updated
          v-text="updated"
        />
      </div>
    </div>
  </DmsCardPanel>
</template>
