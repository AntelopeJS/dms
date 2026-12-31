<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import type { DropdownMenuItem } from "@nuxt/ui";
import type { MockupOverview } from "../../composables/block-preview/useMockupOverview";
import type { MockupPins } from "../../composables/block-preview/useMockupPins";
import type { PreviewVariables } from "../../utils/blockPreviewMessages";
import { rectStyle } from "../../utils/blockPreviewRects";
import type { PreviewTheme } from "../../utils/blockPreview";
import type {
  MockupCategory,
  MockupModule,
  MockupPageState,
  MockupSettings,
  MockupSpace,
} from "../../utils/mockup";
import {
  mockupPageIcon,
  type MockupSidebarExtras,
} from "../../utils/mockupFrame";
import { overviewSectionKey } from "../../utils/mockupOverviewSections";
import {
  frameTitleScale,
  sectionLabelScale,
  showsOpenButton,
} from "../../utils/mockupOverview";
import { shownCapture } from "../../utils/mockupCaptures";
import { flowsOfPage, type MockupFlow } from "../../utils/mockupFlows";
import type { MockupPageBuild } from "../../utils/mockupBuilt";
import type { CanvasTool } from "../../../components/flow-canvas/useCanvasTool";
import { shownArrows } from "../../utils/mockupOverviewArrows";
import MockupCanvas from "./MockupCanvas.vue";
import MockupOverviewArrows from "./MockupOverviewArrows.vue";
import MockupOverviewFrame from "./MockupOverviewFrame.vue";
import MockupOverviewSectionLabel from "./MockupOverviewSectionLabel.vue";
import MockupOverviewMinimap from "./MockupOverviewMinimap.vue";
import MockupOverviewSpaces from "./MockupOverviewSpaces.vue";
import MockupSelectionPill from "./MockupSelectionPill.vue";
import MockupOverviewSlot from "./MockupOverviewSlot.vue";
import MockupOverviewStates from "./MockupOverviewStates.vue";
import MockupPinLayer from "./MockupPinLayer.vue";

/**
 * The Overview: every page of the mockup laid out side by side on
 * `MockupCanvas` (by category, with section labels, navigation arrows, live
 * preview slots, pins, selection pill, Space control and minimap). The pill
 * of a page lists the flows that use it, each opening the Flows tab on it. Captured page images show
 * under the few live slots that draw the picked and visible frames; isolating
 * a page lays out its neighbourhood in three bands and fits the camera on it.
 * Camera updates write CSS transforms and custom properties (`--dms-zoom`,
 * `--dms-title-scale`, `--dms-section-scale`) directly on the canvas. The Overview stays mounted,
 * hidden, while a page is open so its live frames stay booted.
 */
const props = defineProps<{
  overview: MockupOverview;
  pins: MockupPins;
  /** The mockup's name, which a tenant's fixture routes are under. */
  name: string;
  /** The tenant each page is drawn as in SaaS mode; none in single-tenant mode. */
  tenant?: string;
  /** What the sidebar of each page draws besides its menu, by page id: the spec's sketches and the workspace switcher. */
  sidebars: ReadonlyMap<string, MockupSidebarExtras>;
  pages: readonly MockupPageState[];
  /** The sidebar's sections. */
  categories: readonly MockupCategory[];
  /** The mockup's spaces: the Space control shows once there are two. */
  spaces: readonly MockupSpace[];
  /** The mockup's flows: the pill of a page lists those with a step on it. */
  flows: readonly MockupFlow[];
  /** The modules under the app's menu. */
  modules: readonly MockupModule[];
  /** The dashboard's real settings, which a page in the settings layout lists beside it. */
  settings?: MockupSettings;
  /** The mockup's title, which each preview's top bar shows when a page has none. */
  navigationTitle: string;
  /** The CSS variables each live frame draws its page with. */
  variables: PreviewVariables;
  /** Light or dark, the canvas's scheme, for a page that names none. */
  scheme: PreviewTheme;
  /** The viewer's tool: a left drag pans while its Hand is on. */
  tool: CanvasTool;
  /** Whether the minimap shows: not while the DB explorer covers the canvas. */
  hasMinimap: boolean;
  /** The build status of each page a build handles, by id. */
  builds: ReadonlyMap<string, MockupPageBuild>;
  /** The page being synced from its built page, while one is. */
  syncing?: string;
}>();

const emit = defineEmits<{
  open: [page: string, state?: string];
  sync: [page: string];
  flow: [id: string, page: string];
}>();
/** The space whose pages the Overview lays out, none for every page. */
const space = defineModel<string | undefined>("space");

const { t } = useI18n();
const canvas = useTemplateRef<InstanceType<typeof MockupCanvas>>("canvas");
const picked = computed(() => props.overview.picked.value);
/** Whether the frames are large enough for Open to show on a hovered frame: it changes only as the zoom crosses the threshold, so a zoom redraws no frame otherwise. The picked frame shows Open at any zoom. */
const isOpenShown = computed(() =>
  showsOpenButton(props.overview.camera.value.zoom),
);

/** Draws a section's title at its own size on the screen, above its first row's page titles. */
function sectionStyle(width: number) {
  return {
    width: `calc(${width}px / var(--dms-section-scale, 1))`,
    transform: "scale(var(--dms-section-scale, 1))",
    transformOrigin: "bottom left",
  };
}

/** The attributes tests and journeys find the Overview's world and its pan overlay by. */
const OVERVIEW_MARKS = {
  world: "data-dms-mockup-overview-world",
  pan: "data-dms-mockup-overview-pan",
};

/** The custom properties that follow the zoom besides `--dms-zoom`: the scale of a frame's title and of a section's. */
const zoomProperties = (zoom: number) => ({
  "--dms-title-scale": String(frameTitleScale(zoom)),
  "--dms-section-scale": String(sectionLabelScale(zoom)),
});

const pageById = computed(
  () => new Map(props.pages.map((page) => [page.id, page])),
);
const iconById = computed(
  () => new Map(props.pages.map((page) => [page.id, mockupPageIcon(page)])),
);
const blocksById = computed(
  () =>
    new Map(
      props.overview.canvases.value.map(({ page, blocks }) => [
        page.id,
        blocks,
      ]),
    ),
);
const frameById = computed(
  () => new Map(props.overview.frames.value.map((frame) => [frame.id, frame])),
);
/** Each live slot with the page it draws and that page's frame; a slot whose page left the mockup draws nothing. */
const slots = computed(() =>
  props.overview.slots.value.map((id, index) => ({
    index,
    page: id === undefined ? undefined : pageById.value.get(id),
    frame: id === undefined ? undefined : frameById.value.get(id),
  })),
);
const live = computed(
  () =>
    new Set(
      slots.value.flatMap(({ page, frame }) =>
        page && frame ? [page.id] : [],
      ),
    ),
);
/** The pages whose frame shows an image drawn from another key than the page's own: each carries a marker until it is captured again. */
const stale = computed(() => {
  const keys = props.overview.captureKeys.value;
  return new Set(
    props.overview.frames.value.flatMap(({ id }) => {
      const key = keys.get(id);
      const image = shownCapture(
        props.overview.captures.value,
        id,
        props.scheme,
        key,
      );
      return key !== undefined && image && image.key !== key ? [id] : [];
    }),
  );
});
/** The page of the pin being written or of the open card: its frame comes to the front, so the card shows over the frame beside it. */
const raised = computed(
  () =>
    props.pins.draft.value?.page ??
    props.pins.drawn.value.find(
      (pin) => pin.note.id === props.pins.openId.value,
    )?.page,
);

const shown = computed(() =>
  shownArrows(props.overview.arrows.value, picked.value),
);
const quietArrows = computed(() =>
  shown.value.filter((arrow) => arrow.state !== "lit"),
);
const litArrows = computed(() =>
  shown.value.filter((arrow) => arrow.state === "lit"),
);
/** The pages at the other end of the arrows of the page picked, which are marked as it is. */
const linked = computed(
  () =>
    new Set(
      litArrows.value.map((arrow) =>
        arrow.from === picked.value ? arrow.to : arrow.from,
      ),
    ),
);

/** The page the pill names: the picked one, else the isolated one. */
const selected = computed(() => {
  const id = picked.value ?? props.overview.isolated.value;
  return id === undefined ? undefined : pageById.value.get(id);
});

/** The flows with a step on the page the pill names, each opening it on that step. */
const { processI18n } = useTranslation();
const flowItems = computed((): DropdownMenuItem[][] => {
  const page = selected.value?.id;
  if (page === undefined) return [];
  return [
    flowsOfPage(props.flows, page).map((flow) => ({
      label: processI18n(flow.title),
      description: processI18n(flow.role),
      onSelect: () => emit("flow", flow.id, page),
    })),
  ];
});
const flowCount = computed(() => flowItems.value[0]?.length ?? 0);

function toggleIsolation(): void {
  props.overview.isolate(
    props.overview.isolated.value === undefined
      ? selected.value?.id
      : undefined,
  );
}

/** A frame focused with Tab is panned into view, and picked: its arrows stand out. */
function focusFrame(id: string): void {
  props.overview.reveal(id);
  props.overview.pick(id);
}

/** The title of the page `id` is a sub-page of, which its frame's title names first. */
function parentTitle(id: string): string | undefined {
  const parent = pageById.value.get(id)?.parent;
  return parent === undefined ? undefined : pageById.value.get(parent)?.title;
}

/** Whether a press is on the canvas itself or a frame, which leave the focus to the canvas, rather than on a pin or a card. */
function isOnCanvas(target: EventTarget | null): boolean {
  return (
    target === canvas.value?.viewport ||
    (target instanceof Element &&
      target.closest("[data-dms-mockup-overview-frame]") !== null)
  );
}

function onPointerDown(event: PointerEvent): void {
  if (isOnCanvas(event.target)) canvas.value?.focus();
  if (event.target === canvas.value?.viewport) props.overview.pick(undefined);
}
</script>

<template>
  <MockupCanvas
    ref="canvas"
    :camera="overview"
    :tool="tool"
    :label="t('dms.mockup.overview_canvas')"
    :is-open="overview.isOpen.value"
    :zoom-properties="zoomProperties"
    :marks="OVERVIEW_MARKS"
    data-dms-mockup-overview
    @pointerdown="onPointerDown"
  >
    <MockupOverviewArrows :arrows="quietArrows" layer="quiet" />
    <MockupOverviewFrame
      v-for="frame in overview.frames.value"
      :key="frame.id"
      :style="rectStyle(frame.rect)"
      :data-dms-mockup-overview-frame="frame.id"
      :page="pageById.get(frame.id)"
      :icon="iconById.get(frame.id)"
      :parent-title="parentTitle(frame.id)"
      :open-comments="pins.openByPage.value.get(frame.id)"
      :build="builds.get(frame.id)"
      :capture="
        shownCapture(
          overview.captures.value,
          frame.id,
          scheme,
          overview.captureKeys.value.get(frame.id),
        )
      "
      :blocks="blocksById.get(frame.id) ?? []"
      :is-shown="overview.isOpen.value"
      :is-live="live.has(frame.id)"
      :is-picked="picked === frame.id"
      :is-linked="linked.has(frame.id)"
      :is-stale="stale.has(frame.id)"
      :shows-open-on-hover="isOpenShown"
      :is-syncing="syncing === frame.id"
      :is-busy="syncing !== undefined"
      @pick="overview.pick(frame.id)"
      @open="emit('open', frame.id)"
      @sync="emit('sync', frame.id)"
      @focus="focusFrame(frame.id)"
    />
    <div
      v-for="entry in overview.labels.value"
      :key="overviewSectionKey(entry.label)"
      class="pointer-events-none absolute h-0"
      :style="{ left: `${entry.x}px`, top: `${entry.y}px` }"
      :data-dms-mockup-overview-section="overviewSectionKey(entry.label)"
    >
      <div
        class="absolute bottom-full left-0"
        :style="sectionStyle(entry.width)"
      >
        <MockupOverviewSectionLabel :label="entry.label" class="bg-muted" />
      </div>
    </div>
    <MockupOverviewArrows :arrows="litArrows" layer="lit" />
    <MockupOverviewStates
      :overview="overview"
      :pages="pages"
      :categories="categories"
      :modules="modules"
      :settings="settings"
      :navigation-title="navigationTitle"
      :name="name"
      :tenant="tenant"
      :sidebars="sidebars"
      :variables="variables"
      :scheme="scheme"
      @open="(page, state) => emit('open', page, state)"
    />
    <div
      v-for="slot in slots"
      v-show="slot.page && slot.frame"
      :key="slot.index"
      class="pointer-events-none absolute"
      :style="slot.frame && rectStyle(slot.frame.rect)"
      :data-dms-mockup-overview-slot="slot.page?.id"
    >
      <template v-if="slot.page && slot.frame">
        <MockupOverviewSlot
          :page="slot.page"
          :pages="pages"
          :categories="categories"
          :modules="modules"
          :settings="settings"
          :title="navigationTitle"
          :mockup="name"
          :tenant="tenant"
          :sidebar="sidebars.get(slot.page.id) ?? {}"
          :height="slot.frame.rect.height"
          :drawing="overview.drawingOf(slot.page.id)"
          :is-moving="overview.isMoving"
          :variables="variables"
          :is-active="overview.isOpen.value"
          @report="overview.report"
          @booted="overview.booted(slot.index)"
          @capture="overview.capture"
          @capture-failed="overview.captureFailed"
        />
      </template>
    </div>
    <div
      v-for="frame in overview.frames.value"
      :key="frame.id"
      class="pointer-events-none absolute"
      :class="{ 'z-10': raised === frame.id }"
      :style="rectStyle(frame.rect)"
      :data-dms-mockup-overview-pins="frame.id"
    >
      <MockupPinLayer
        v-if="overview.isOpen.value"
        :pins="pins"
        :page="frame.id"
      />
    </div>
    <template #screen>
      <MockupSelectionPill
        v-if="selected && !pins.isPlacing.value"
        tab="overview"
        :title="selected.title"
        :icon="iconById.get(selected.id)"
        :is-isolated="overview.isolated.value !== undefined"
        @action="emit('open', selected.id)"
        @isolate="toggleIsolation"
      >
        <UDropdownMenu
          v-if="flowCount > 0"
          :items="flowItems"
          :content="{ align: 'center' }"
        >
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-ph-path"
            trailing-icon="i-ph-caret-down"
            class="rounded-pill"
            data-dms-selection-flows
          >
            {{ t("dms.mockup.flows.of_page", { count: flowCount }, flowCount) }}
          </UButton>
        </UDropdownMenu>
      </MockupSelectionPill>
      <MockupOverviewSpaces
        v-if="overview.isOpen.value && spaces.length > 1"
        v-model:space="space"
        class="absolute top-3 right-4 z-40"
        :spaces="spaces"
      />
      <MockupOverviewMinimap
        v-if="hasMinimap && overview.isOpen.value"
        data-dms-canvas-cover="corner"
        class="absolute right-4 bottom-4 z-50"
        :canvas="overview"
      />
    </template>
  </MockupCanvas>
</template>
