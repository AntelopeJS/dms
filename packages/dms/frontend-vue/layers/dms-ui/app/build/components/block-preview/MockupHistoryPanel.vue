<script setup lang="ts">
import { computed } from "vue";
import type { DrawerSide } from "../../composables/block-preview/useDrawerLayout";
import { formatActivityTime } from "../activity-feed/activityFeedDays";
import { groupVersionsByDay } from "../../utils/mockupVersionDays";
import { layoutVersionGraph } from "../../utils/mockupVersionGraph";
import type { MockupDrawing } from "../../utils/mockupDrawing";
import type {
  MockupSentVia,
  MockupVersionAuthor,
  MockupVersionSending,
  MockupVersionSummary,
} from "../../utils/mockupVersions";
import { versionSummaryText } from "../../utils/versionSummary";
import MockupFloatingPanel from "./MockupFloatingPanel.vue";

/**
 * The floating panel of a mockup's versions, newest first and grouped by
 * day along a timeline: what each changed, by whom and when, how many pages
 * it added, changed and removed, and how many comments were pinned on it.
 * Preview shows a version read-only in the canvas; Restore asks to write it
 * back. The newest one is the mockup as it is, so it offers neither, and it
 * cannot be deleted. Each version draws in a lane of a git-style graph: a
 * restore starts a new lane off the version it restored, and a version made
 * from another than the one just before it says so. A design system's
 * versions draw in it too: they carry no page counts or comments, take their
 * own title and cannot be deleted. A version sent to a customer says how and
 * when it was last sent, and shows the image of each page it was sent with,
 * which opens at full size. While the Studio draws each version for the
 * staging, the panel says whether every one is drawn, which one is being
 * drawn, or which one failed.
 */
type ShownVersion = MockupVersionSummary & {
  comments?: number;
  sent?: readonly MockupVersionSending[];
};

const props = withDefaults(
  defineProps<{
    /** The canvas corner the panel floats at. */
    side: DrawerSide;
    /** Floats below a banner that covers the top of the canvas. */
    isLowered?: boolean;
    /** The versions, with how many comments were pinned on each and each time it was sent to a customer, when it has any. */
    versions: readonly ShownVersion[];
    /** The number of the version the canvas previews. */
    previewing?: number;
    isLoading: boolean;
    hasFailed: boolean;
    /** What the panel is titled; "History" when it names none. */
    title?: string;
    /** Whether a version other than the newest offers Delete. */
    canDelete?: boolean;
    /** Where the image of a page a version was sent with loads from, by its digest; without it, a sent version shows no images. */
    sentImageUrl?: (digest: string) => string;
    /** Where the drawing of the versions for the staging stands; none while the Studio draws none. */
    drawing?: MockupDrawing;
  }>(),
  { canDelete: true, sentImageUrl: undefined },
);
const emit = defineEmits<{
  preview: [seq: number];
  restore: [seq: number];
  delete: [seq: number];
  close: [];
}>();

const AUTHOR_KEYS: Record<MockupVersionAuthor, string> = {
  ai: "dms.mockup.history_by_ai",
  you: "dms.mockup.history_by_you",
  disk: "dms.mockup.history_by_disk",
};

const SENT_KEYS: Record<MockupSentVia, string> = {
  pdf: "dms.mockup.history_sent_pdf",
  "customer-file": "dms.mockup.history_sent_customer_file",
};

const COUNT_KINDS = [
  { kind: "added", tone: "text-success", key: "history_pages_added" },
  { kind: "changed", tone: "text-warning", key: "history_pages_changed" },
  { kind: "removed", tone: "text-error", key: "history_pages_removed" },
] as const;

const { t, te, locale } = useI18n();
const newest = computed(() => props.versions[0]?.seq);
const graph = computed(() => layoutVersionGraph(props.versions));
const days = computed(() =>
  groupVersionsByDay(props.versions, locale.value, {
    today: t("dms.mockup.history_today"),
    yesterday: t("dms.mockup.history_yesterday"),
  }),
);

/** The width of a lane of the graph, in pixels. */
const LANE_WIDTH = 14;
/** How far from the top of a row the middle of its dot is, in pixels. */
const DOT_MIDDLE = 7;
const laneX = (lane: number) => lane * LANE_WIDTH + 5;
const graphPadding = computed(() => `${graph.value.lanes * LANE_WIDTH + 7}px`);

function commentsLabel(count: number): string {
  return t("dms.mockup.history_comments", { count }, count);
}

/** How and when `version` was last sent, and how many times it was sent before, as one sentence. */
function sentLabel(
  version: ShownVersion,
  sending: MockupVersionSending,
): string {
  const before = (version.sent?.length ?? 1) - 1;
  return t(
    SENT_KEYS[sending.via],
    { time: formatActivityTime(sending.at, locale.value), count: before },
    before,
  );
}

const DRAWING_KEYS = {
  ready: "dms.mockup.history_drawn",
  drawing: "dms.mockup.history_drawing",
  failed: "dms.mockup.history_drawing_failed",
} as const;

/** Where the drawing of the versions for the staging stands, as one sentence. */
const drawingText = computed(
  () =>
    props.drawing &&
    t(DRAWING_KEYS[props.drawing.state], { number: props.drawing.version }),
);

/** The newest time `version` was sent to a customer, as a list of one; empty when it never was. */
function newestSending(version: ShownVersion): MockupVersionSending[] {
  return version.sent?.slice(-1) ?? [];
}

function pageCounts(version: MockupVersionSummary) {
  return COUNT_KINDS.flatMap(({ kind, tone, key }) => {
    const count = version.pages?.[kind] ?? 0;
    return count > 0
      ? [{ kind, tone, label: t(`dms.mockup.${key}`, { count }, count) }]
      : [];
  });
}
</script>

<template>
  <MockupFloatingPanel
    :side="side"
    :is-lowered="isLowered"
    :title="title ?? t('dms.mockup.history')"
    :close-label="t('dms.mockup.history_close')"
    data-dms-mockup-history-panel
    @close="emit('close')"
  >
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
    >
      {{ t("dms.mockup.history_empty") }}
    </p>
    <p
      v-if="drawing"
      class="px-3 py-2 text-xs"
      :class="drawing.state === 'failed' ? 'text-error' : 'text-muted'"
      :role="drawing.state === 'failed' ? 'alert' : 'status'"
      data-dms-mockup-history-drawing
      :data-dms-mockup-history-drawing-state="drawing.state"
    >
      {{ drawingText }}
    </p>
    <div class="px-3 pb-2">
      <section
        v-for="day in days"
        :key="day.key"
        class="text-xs"
        data-dms-mockup-history-day
      >
        <h3
          v-if="day.title"
          class="text-muted text-2xs mt-3 mb-1.5 tracking-wide uppercase"
        >
          {{ day.title }}
        </h3>
        <ul>
          <li
            v-for="version in day.versions"
            :key="version.seq"
            class="relative pb-3.5"
            :style="{ paddingInlineStart: graphPadding }"
            :data-dms-mockup-version="version.seq"
            :data-dms-mockup-version-previewing="
              version.seq === previewing || undefined
            "
          >
            <template v-if="graph.rows.get(version.seq)">
              <span
                v-for="lane in graph.rows.get(version.seq)?.above"
                :key="`above-${lane}`"
                class="absolute top-0 w-px bg-[var(--ui-border-accented)]"
                :style="{
                  insetInlineStart: `${laneX(lane)}px`,
                  height: `${DOT_MIDDLE}px`,
                }"
                aria-hidden="true"
                data-dms-mockup-version-line="above"
              />
              <span
                v-for="lane in graph.rows.get(version.seq)?.below"
                :key="`below-${lane}`"
                class="absolute bottom-0 w-px bg-[var(--ui-border-accented)]"
                :style="{
                  insetInlineStart: `${laneX(lane)}px`,
                  top: `${DOT_MIDDLE}px`,
                }"
                aria-hidden="true"
                data-dms-mockup-version-line="below"
              />
              <span
                v-for="lane in graph.rows.get(version.seq)?.forks"
                :key="`fork-${lane}`"
                class="absolute h-px bg-[var(--ui-border-accented)]"
                :style="{
                  insetInlineStart: `${laneX(graph.rows.get(version.seq)?.lane ?? 0)}px`,
                  width: `${(lane - (graph.rows.get(version.seq)?.lane ?? 0)) * LANE_WIDTH}px`,
                  top: `${DOT_MIDDLE}px`,
                }"
                aria-hidden="true"
                data-dms-mockup-version-line="fork"
              />
            </template>
            <span
              class="rounded-pill absolute top-0.5 size-2.75 flex-none border-[calc(var(--border-width-thin)*1.5)]"
              :class="
                version.seq === newest
                  ? 'border-info bg-info text-info shadow-halo-sm'
                  : version.seq === previewing
                    ? 'border-primary bg-primary/30'
                    : 'bg-default border-[var(--ui-text-muted)]'
              "
              :style="{
                insetInlineStart: `${(graph.rows.get(version.seq)?.lane ?? 0) * LANE_WIDTH}px`,
              }"
              aria-hidden="true"
              :data-dms-mockup-version-dot="
                version.seq === newest ? 'current' : undefined
              "
              :data-dms-mockup-version-lane="graph.rows.get(version.seq)?.lane"
            />
            <div class="min-w-0 flex-1">
              <p
                class="text-default line-clamp-3 font-medium"
                data-dms-mockup-version-summary
              >
                {{ versionSummaryText(version, t, te) }}
              </p>
              <p
                class="text-muted text-2xs mt-0.5 flex flex-wrap items-center gap-x-3"
              >
                <span class="text-default font-medium">
                  {{ t("dms.mockup.history_version", { number: version.seq }) }}
                </span>
                <span>{{ t(AUTHOR_KEYS[version.by]) }}</span>
                <time :datetime="version.at">
                  {{ formatActivityTime(version.at, locale) }}
                </time>
                <span v-if="version.seq === newest" class="text-info">
                  {{ t("dms.mockup.history_current") }}
                </span>
                <span
                  v-if="graph.rows.get(version.seq)?.from !== undefined"
                  :data-dms-mockup-version-from="
                    graph.rows.get(version.seq)?.from
                  "
                >
                  {{
                    t("dms.mockup.history_from", {
                      number: graph.rows.get(version.seq)?.from,
                    })
                  }}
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
                class="text-2xs mt-0.5 flex flex-wrap gap-x-2"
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
              <div
                v-for="sending in newestSending(version)"
                :key="sending.at"
                class="mt-1"
                :data-dms-mockup-version-sent="sending.via"
              >
                <p class="text-success text-2xs flex items-center gap-1">
                  <UIcon
                    name="i-ph-paper-plane-tilt"
                    class="size-3.5 flex-none"
                    aria-hidden="true"
                  />
                  <span>{{ sentLabel(version, sending) }}</span>
                </p>
                <ul
                  v-if="sentImageUrl"
                  class="mt-1 flex gap-1 overflow-x-auto"
                  data-dms-mockup-version-sent-images
                >
                  <li
                    v-for="[page, digest] in Object.entries(sending.pages)"
                    :key="page"
                    class="flex-none"
                  >
                    <ULink
                      :to="
                        sentImageUrl(sending.pictures?.[page]?.full ?? digest)
                      "
                      external
                      target="_blank"
                      rel="noopener"
                      class="block"
                      :title="page"
                      :data-dms-mockup-version-sent-image="page"
                    >
                      <img
                        :src="sentImageUrl(digest)"
                        :alt="page"
                        loading="lazy"
                        decoding="async"
                        class="ring-default bg-default block h-8 w-12 rounded-sm object-cover object-top ring"
                      />
                    </ULink>
                  </li>
                </ul>
              </div>
              <div
                v-if="version.seq !== newest"
                class="mt-1.5 flex flex-wrap gap-1.5"
              >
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
                <UButton
                  v-if="canDelete"
                  size="xs"
                  color="error"
                  variant="ghost"
                  icon="i-ph-trash"
                  :data-dms-mockup-version-delete="version.seq"
                  @click="emit('delete', version.seq)"
                >
                  {{ t("dms.mockup.history_delete") }}
                </UButton>
              </div>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </MockupFloatingPanel>
</template>
