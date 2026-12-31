<script setup lang="ts">
import { computed, ref } from "vue";
import type { MockupOverview } from "../../composables/block-preview/useMockupOverview";
import type { PreviewTheme } from "../../utils/blockPreview";
import type { PreviewVariables } from "../../utils/blockPreviewMessages";
import type {
  MockupCategory,
  MockupModule,
  MockupPageState,
  MockupSettings,
} from "../../utils/mockup";
import { shownCapture } from "../../utils/mockupCaptures";
import type { MockupSidebarExtras } from "../../utils/mockupFrame";
import {
  OVERVIEW_MIN_HEIGHT,
  showsStateBadges,
} from "../../utils/mockupOverview";
import { statePageId, statePagesOf } from "../../utils/mockupPageStates";
import MockupOverviewSlot from "./MockupOverviewSlot.vue";

/**
 * The states of the pages on the Overview: under each page that has some, a
 * badge with their count, which unfolds the picture of each state below the
 * page, over the diagram and without moving it. A picture missing is drawn in
 * a hidden frame, two at a time, and kept with the pages' own. From far away
 * the badges hide, since a row's would overlap.
 */
const props = defineProps<{
  overview: MockupOverview;
  pages: readonly MockupPageState[];
  categories: readonly MockupCategory[];
  modules: readonly MockupModule[];
  settings?: MockupSettings;
  navigationTitle: string;
  name: string;
  tenant?: string;
  sidebars: ReadonlyMap<string, MockupSidebarExtras>;
  variables: PreviewVariables;
  scheme: PreviewTheme;
}>();
const emit = defineEmits<{ open: [page: string, state: string] }>();

/** How many hidden frames draw the missing pictures at once. */
const DRAWING_FRAMES = 2;

const { t } = useI18n();
const opened = ref<string>();
const pageById = computed(
  () => new Map(props.pages.map((page) => [page.id, page])),
);
const isShown = computed(() =>
  showsStateBadges(props.overview.camera.value.zoom),
);
const badges = computed(() =>
  props.overview.frames.value.flatMap((frame) => {
    const page = pageById.value.get(frame.id);
    return page?.states?.length ? [{ frame, page }] : [];
  }),
);
const tray = computed(() =>
  isShown.value
    ? badges.value.find(({ page }) => page.id === opened.value)
    : undefined,
);
const trayPages = computed(() =>
  tray.value ? statePagesOf([tray.value.page]) : [],
);

function pictureOf(id: string) {
  return shownCapture(
    props.overview.captures.value,
    id,
    props.scheme,
    props.overview.captureKeys.value.get(id),
  );
}

const drawn = computed(() =>
  trayPages.value
    .filter((page) => {
      const key = props.overview.captureKeys.value.get(page.id);
      return key !== undefined && props.overview.needsCapture(page.id, key);
    })
    .slice(0, DRAWING_FRAMES),
);

function heightOf(page: MockupPageState): number {
  const own = tray.value && props.overview.heightOf(tray.value.page.id);
  return Math.max(
    props.overview.heightOf(page.id) ?? own ?? 0,
    OVERVIEW_MIN_HEIGHT,
  );
}

function toggle(page: string): void {
  opened.value = opened.value === page ? undefined : page;
}

/** The camera of the hidden frames, which never moves: one object, since the frames read its ref. */
const camera = { isMoving: ref(false) };
</script>

<template>
  <template v-if="isShown">
    <div
      v-for="{ frame, page } in badges"
      :key="frame.id"
      class="absolute z-20 h-0"
      :style="{
        left: `${frame.rect.x}px`,
        top: `${frame.rect.y + frame.rect.height}px`,
      }"
    >
      <UButton
        size="xs"
        color="neutral"
        variant="outline"
        icon="i-ph-stack"
        class="dms-overview-states-badge rounded-pill bg-default absolute top-0 left-0 shadow-md"
        :aria-expanded="opened === frame.id"
        :data-dms-mockup-overview-states="frame.id"
        data-dms-canvas-cover
        @pointerdown.stop
        @click.stop="toggle(frame.id)"
      >
        {{
          t(
            "dms.mockup.states_badge",
            { count: page.states?.length ?? 0 },
            page.states?.length ?? 0,
          )
        }}
      </UButton>
    </div>
  </template>
  <div
    v-if="tray"
    class="absolute z-50 h-0"
    :style="{
      left: `${tray.frame.rect.x}px`,
      top: `${tray.frame.rect.y + tray.frame.rect.height}px`,
    }"
  >
    <section
      class="dms-overview-states-tray bg-default border-default border-thin absolute top-0 left-0 w-208 rounded-lg p-3 shadow-lg"
      :aria-label="t('dms.mockup.states_of', { page: tray.page.title })"
      data-dms-mockup-overview-states-tray
      data-dms-canvas-cover
      @pointerdown.stop
      @wheel.stop
      @click.stop
    >
      <header class="mb-2 flex items-center justify-between gap-2">
        <h2 class="text-highlighted truncate text-sm font-semibold">
          {{ t("dms.mockup.states_of", { page: tray.page.title }) }}
        </h2>
        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-ph-x"
          :aria-label="t('dms.mockup.states_close')"
          @click="opened = undefined"
        />
      </header>
      <ul class="grid grid-cols-4 gap-3">
        <li v-for="entry in tray.page.states" :key="entry.name">
          <UButton
            color="neutral"
            variant="ghost"
            class="group flex w-full flex-col items-stretch gap-1 p-1 text-start"
            :data-dms-mockup-overview-state="entry.name"
            @click="emit('open', tray.page.id, entry.name)"
          >
            <span
              class="border-default border-thin group-hover:border-primary bg-muted block h-28 overflow-hidden rounded-md"
            >
              <img
                v-if="pictureOf(statePageId(tray.page.id, entry.name))"
                :src="pictureOf(statePageId(tray.page.id, entry.name))?.url"
                alt=""
                draggable="false"
                class="block h-full w-full object-cover object-top"
              />
            </span>
            <span class="text-default block truncate text-xs">
              {{ entry.title }}
            </span>
          </UButton>
        </li>
      </ul>
    </section>
  </div>
  <div
    v-if="drawn.length > 0"
    class="pointer-events-none invisible fixed top-0 left-0 -z-10 size-0 overflow-hidden"
    aria-hidden="true"
    inert
    data-dms-mockup-overview-state-captures
  >
    <div
      v-for="page in drawn"
      :key="page.id"
      :data-dms-mockup-overview-slot="page.id"
    >
      <MockupOverviewSlot
        :page="page"
        :pages="pages"
        :categories="categories"
        :modules="modules"
        :settings="settings"
        :title="navigationTitle"
        :mockup="name"
        :tenant="tenant"
        :sidebar="sidebars.get(tray?.page.id ?? '') ?? {}"
        :height="heightOf(page)"
        :drawing="overview.drawingOf(page.id, false)"
        :is-moving="camera.isMoving"
        :variables="variables"
        is-active
        @report="overview.report"
        @capture="overview.capture"
        @capture-failed="overview.captureFailed"
      />
    </div>
  </div>
</template>

<style scoped>
.dms-overview-states-badge {
  transform: scale(calc(1 / var(--dms-zoom, 1))) translate(0.25rem, 0.5rem);
  transform-origin: top left;
}

.dms-overview-states-tray {
  transform: scale(calc(1 / var(--dms-zoom, 1))) translate(0, 2.75rem);
  transform-origin: top left;
}
</style>
