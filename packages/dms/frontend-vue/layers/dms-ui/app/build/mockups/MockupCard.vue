<script setup lang="ts">
import { computed } from "vue";
import {
  formatDateTime,
  formatRelativeTime,
} from "#dms-core/app/utils/formatter";
import MockupBuiltIcon from "../components/block-preview/MockupBuiltIcon.vue";
import MockupSyncButton from "../components/block-preview/MockupSyncButton.vue";
import type { MockupSource, MockupSummary } from "../utils/mockup";
import {
  type MockupPageBuild,
  type MockupRelatedPage,
  pageBuildOf,
} from "../utils/mockupBuilt";
import { badgeOf, pageRowsOf, stageOf } from "../utils/mockupCard";
import type { CardImageState } from "../utils/mockupCardImage";
import { mockupViewerPath } from "../utils/mockupLinks";
import { displayTitle } from "../utils/mockupTitles";
import type { SketchScheme } from "../utils/sketch";
import MockupThumbnail from "./MockupThumbnail.vue";

/**
 * One mockup of the Mockups page, laid out as a template card of the mailing
 * module: the stored image of its first page in the dashboard's scheme (an
 * icon when it has none, a dimmed image under an Updating pill while it is
 * redrawn), its stage over the image, its title with a menu to open,
 * rename, copy or delete it, where it came from, its open comments, and when it last changed. The
 * whole card opens the viewer. It lists the real pages a built mockup made,
 * each a link of its own, and each page of the mockup that copies or extends
 * a built page, with Sync from build and, unless it matches its built
 * page, its build status, as the viewer shows them.
 */
const props = defineProps<{
  mockup: MockupSummary;
  /** The color scheme of the dashboard, whose stored image the card shows. */
  scheme: SketchScheme;
  /** Where the image of `scheme` stands against the dashboard's scheme and locale. */
  imageState: CardImageState;
  /** The id of this mockup's page being synced from its built page, while one is. */
  resyncing?: string;
  /** A page of any mockup is being synced: every sync button waits. */
  isSyncBusy: boolean;
}>();

const emit = defineEmits<{
  open: [];
  rename: [];
  duplicate: [];
  delete: [];
  resync: [page: MockupRelatedPage];
}>();

const META_SEPARATOR = " · ";
const SOURCE_KEYS: Record<MockupSource, string> = {
  chat: "dms.mockup.source_chat",
  "claude-code": "dms.mockup.source_claude_code",
  codex: "dms.mockup.source_codex",
};

const { t, locale } = useI18n();
const { processI18n } = useTranslation();

const badge = computed(() => badgeOf(stageOf(props.mockup)));
function differingBuild(
  page: MockupRelatedPage | undefined,
): MockupPageBuild | undefined {
  const build = page && pageBuildOf(page.built);
  return build?.status === "matches" ? undefined : build;
}
const pageRows = computed(() =>
  pageRowsOf(props.mockup).map((row) => ({
    ...row,
    title: displayTitle(row.title, (text) => processI18n(text)),
    build: differingBuild(row.related),
  })),
);
const statusLabel = computed(() =>
  t(`dms.mockup.${badge.value.key}`, badge.value.params ?? {}),
);
const label = computed(() => props.mockup.title || props.mockup.name);
const viewerLink = computed(() => mockupViewerPath(props.mockup.name));
const updated = computed(() =>
  t("dms.mockup.card_updated", {
    time: formatRelativeTime(props.mockup.updatedAt, t, locale.value),
  }),
);
const updatedExact = computed(
  () => formatDateTime(props.mockup.updatedAt, locale.value) ?? undefined,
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
      <MockupThumbnail
        :name="mockup.name"
        :scheme="scheme"
        :captured-at="mockup.captures[scheme]?.capturedAt"
        :state="imageState"
      />
      <span
        class="bg-default rounded-pill pointer-events-none absolute top-2.5 left-2.5 z-10"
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
            "dms.mockup.open_comments",
            { count: mockup.openComments },
            mockup.openComments,
          )
        }}
      </UBadge>
    </div>
    <div
      class="border-default border-t-thin flex flex-1 flex-col gap-1.5 px-3.5 pt-3 pb-3"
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
      <p class="text-dimmed font-label truncate text-xs" data-dms-mockup-meta>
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
        v-if="pageRows.length > 0"
        class="flex flex-wrap gap-x-3 gap-y-1"
        :aria-label="t('dms.mockup.built_pages')"
      >
        <li
          v-for="row in pageRows"
          :key="row.key"
          class="flex items-center gap-1"
          :data-dms-mockup-related-page="row.related?.id"
        >
          <DmsLink
            v-if="row.path"
            :to="row.path"
            class="text-primary relative text-xs hover:underline"
            data-dms-mockup-page
          >
            {{ row.title }}
          </DmsLink>
          <span v-else class="text-muted text-xs">{{ row.title }}</span>
          <template v-if="row.related">
            <MockupBuiltIcon :build="row.build" tabindex="0" class="relative" />
            <MockupSyncButton
              :relation="row.related.built"
              :is-syncing="resyncing === row.related.id"
              :is-busy="isSyncBusy"
              variant="link"
              size="xs"
              color="neutral"
              class="relative font-normal"
              data-dms-mockup-resync
              @sync="row.related && emit('resync', row.related)"
            />
          </template>
        </li>
      </ul>
      <div
        class="border-default text-muted border-t-thin font-label mt-auto flex items-center gap-3 pt-2 text-xs"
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
