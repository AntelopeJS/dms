<script setup lang="ts">
import { useNow } from "@vueuse/core";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import type { BuildPreviews } from "../../../composables/block-preview/useBuildPreviews";
import { useMockupBuildText } from "../../../composables/block-preview/useMockupBuildText";
import { useMockupBuiltText } from "../../../composables/block-preview/useMockupBuiltText";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import {
  type BuildListPage,
  showsBuiltPage,
} from "../../../utils/mockupBuildList";
import { isBuildSilent, isPageOver } from "../../../utils/mockupBuildRun";
import { appPathOf } from "../../../utils/mockupCard";
import MockupSyncButton from "../MockupSyncButton.vue";
import MockupBuildChanges from "./MockupBuildChanges.vue";
import MockupBuildFigure from "./MockupBuildFigure.vue";
import MockupBuildHeading from "./MockupBuildHeading.vue";

/**
 * The page picked: how it stands, what the build changes in it, and its
 * image, beside the app's page today when the build updates one. A page that
 * failed shows its error and can be run again alone, as can one a stopped
 * agent left; one built leads to it in the app; one to sync first offers the
 * sync.
 */
const props = defineProps<{
  workbench: MockupWorkbench;
  previews: BuildPreviews;
  page: BuildListPage;
}>();

type Shown = "both" | "before" | "after";

const TICK_MS = 1000;
const PREFIX = "dms.mockup.build_page";

const { t } = useI18n();
const { statusOf } = useMockupBuildText();
const { hintOf } = useMockupBuiltText();
const { building, syncBuild } = props.workbench;
const { list, visits, run, isSending } = building;
const root = useTemplateRef("root");
const now = useNow({ interval: TICK_MS });

const shown = ref<Shown>("both");
const shownItems = computed(() =>
  (["both", "before", "after"] as const).map((value) => ({
    value,
    label: t(`${PREFIX}.show_${value}`),
  })),
);

const build = computed(() => props.page.plan?.build);
const status = computed(() => statusOf(props.page));
const changes = computed(() =>
  props.page.run?.state === "built" ? [] : (props.page.plan?.changes ?? []),
);
/** Why the build cannot take the page as it is, or cannot say what it changes. */
const hint = computed(() => {
  const { value } = build;
  if (!value || props.page.run) return undefined;
  const { status: standing } = value;
  return standing === "to_create" || standing === "edited_locally"
    ? undefined
    : hintOf(value);
});
const toSync = computed(() => {
  const { value } = build;
  const isStale =
    value?.status === "built_changed" || value?.status === "both_changed";
  return isStale && !props.page.run ? value.relation : undefined;
});

const isCompared = computed(() => showsBuiltPage(props.page));
const before = computed(() =>
  isCompared.value ? props.previews.before(props.page.id) : undefined,
);
const hasBefore = computed(
  () => before.value?.status === "ready" || before.value?.status === "pending",
);
const figures = computed(() => {
  const { value: built } = before;
  const own = props.previews.after(props.page.id);
  if (!built) {
    const isNew =
      build.value?.status === "to_create" && props.page.run?.state !== "built";
    return [{ caption: isNew ? "new" : "page", preview: own } as const];
  }
  return [
    { caption: "before", preview: built } as const,
    { caption: "after", preview: own } as const,
  ].filter(({ caption }) => shown.value === "both" || shown.value === caption);
});

const appPath = computed(() =>
  props.page.run?.state === "built"
    ? (appPathOf(props.page.run.path) ?? appPathOf(build.value?.relation?.ref))
    : undefined,
);
/** A page can be run again once it failed, or once the agent that worked on it stopped. */
const canRetry = computed(() => {
  const { run: page } = props.page;
  if (!page || !run.value) return false;
  if (page.state === "failed") return true;
  const isLeft = !isPageOver(page) && page.state !== "waiting";
  return isLeft && isBuildSilent(run.value, now.value.getTime());
});

const pointed = ref<number>();
/** The block removed whose line was clicked, whose outline stays lit. */
const located = ref<number>();
watch(
  () => props.page.id,
  () => {
    pointed.value = undefined;
    located.value = undefined;
    const detail = root.value?.closest("[data-dms-mockup-build-detail]");
    if (detail) detail.scrollTop = 0;
  },
);

async function showLocated(): Promise<void> {
  await nextTick();
  const image = root.value?.querySelector(
    '[data-dms-mockup-build-image="before"]',
  );
  const outline = image?.querySelector(
    `[data-dms-mockup-build-outline="${located.value}"]`,
  );
  (outline ?? image)?.scrollIntoView({ block: "center", behavior: "smooth" });
}

/** Whether the line of a block removed was clicked while the image that shows it was on its way. */
let isLocating = false;
async function locate(index: number): Promise<void> {
  located.value = index;
  isLocating = before.value?.status !== "ready";
  if (shown.value === "after") shown.value = "before";
  await showLocated();
}
watch(
  () => before.value?.status,
  async (status) => {
    if (status !== "ready" || !isLocating) return;
    isLocating = false;
    if (located.value !== undefined) await showLocated();
  },
);

async function pick(index: number): Promise<void> {
  const change = changes.value[index];
  if (!change) return;
  if (change.kind === "removed") await locate(index);
  else visits.openChange(props.page.id, change);
}
</script>

<template>
  <div ref="root" class="space-y-4">
    <MockupBuildHeading :title="page.title">
      <span
        v-if="status"
        class="flex items-center gap-1"
        :class="status.text"
        data-dms-mockup-build-status
      >
        <UIcon :name="status.icon" class="size-3.5" />
        {{ status.label }}
      </span>
      <template #actions>
        <DmsSegmentedControl
          v-if="isCompared"
          v-model="shown"
          size="sm"
          :items="shownItems"
          :aria-label="t(`${PREFIX}.show`)"
          data-dms-mockup-build-show
        />
        <UButton
          v-if="appPath"
          size="sm"
          icon="i-ph-arrow-square-out"
          :to="appPath"
          target="_blank"
          data-dms-mockup-build-open-app
        >
          {{ t(`${PREFIX}.open_page_app`) }}
        </UButton>
        <UButton
          v-if="page.plan"
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-ph-pencil-simple"
          data-dms-mockup-build-open-page
          @click="visits.openPage(page.id)"
        >
          {{ t(`${PREFIX}.open_studio`) }}
        </UButton>
        <div class="flex gap-1">
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-ph-caret-left"
            :aria-label="t('dms.pagination.previous_page')"
            :disabled="!list.canStep(-1)"
            data-dms-mockup-build-previous
            @click="list.step(-1)"
          />
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-ph-caret-right"
            :aria-label="t('dms.pagination.next_page')"
            :disabled="!list.canStep(1)"
            data-dms-mockup-build-next
            @click="list.step(1)"
          />
        </div>
      </template>
    </MockupBuildHeading>

    <div
      v-if="page.run?.error || canRetry"
      class="border-default bg-default border-thin flex flex-wrap items-start justify-between gap-3 rounded-lg p-3 text-sm"
      :class="{ 'border-error': page.run?.error }"
    >
      <p
        v-if="page.run?.error"
        class="text-error min-w-0 flex-1 basis-56 break-words whitespace-pre-line"
        data-dms-mockup-build-error
      >
        {{ page.run.error }}
      </p>
      <p v-else class="text-muted min-w-0 flex-1 basis-56">
        {{ t(`${PREFIX}.stopped`) }}
      </p>
      <UButton
        v-if="canRetry"
        size="sm"
        color="neutral"
        variant="outline"
        icon="i-ph-arrow-clockwise"
        :disabled="isSending"
        :aria-label="t(`${PREFIX}.retry_page`, { title: page.title })"
        :data-dms-mockup-build-retry="page.id"
        @click="building.retry([page.id])"
      >
        {{ t(`${PREFIX}.retry`) }}
      </UButton>
    </div>

    <div
      v-if="hint"
      class="border-default bg-default border-thin flex flex-wrap items-start justify-between gap-3 rounded-lg p-3 text-sm"
    >
      <p class="text-muted min-w-0 flex-1 basis-56" data-dms-mockup-build-hint>
        {{ hint }}
      </p>
      <MockupSyncButton
        v-if="toSync"
        size="sm"
        color="neutral"
        variant="outline"
        :relation="toSync"
        :is-syncing="syncBuild.syncing.value === page.id"
        :is-busy="syncBuild.syncing.value !== undefined"
        :data-dms-mockup-build-sync="page.id"
        @sync="syncBuild.sync(page.id)"
      />
    </div>

    <MockupBuildChanges
      v-if="changes.length > 0"
      :changes="changes"
      :highlighted="pointed ?? located"
      :has-before="hasBefore"
      @pick="pick"
      @point="pointed = $event"
    />

    <p v-if="!page.plan" class="text-muted text-sm">
      {{ t(`${PREFIX}.page_gone`) }}
    </p>
    <div
      v-else
      class="grid items-start gap-4"
      :class="figures.length > 1 ? '@3xl/detail:grid-cols-2' : 'max-w-3xl'"
    >
      <MockupBuildFigure
        v-for="{ caption, preview } in figures"
        :key="caption"
        :caption="caption"
        :title="page.title"
        :preview="preview"
        :changes="changes"
        :highlighted="pointed ?? located"
        @pick="pick"
        @point="pointed = $event"
        @retry="previews.retry(page.id)"
      />
    </div>
  </div>
</template>
