<script setup lang="ts">
import { computed, ref, useTemplateRef } from "vue";
import type { MockupOverview } from "../../composables/block-preview/useMockupOverview";
import type { MockupPins } from "../../composables/block-preview/useMockupPins";
import type {
  PreviewRect,
  PreviewVariables,
} from "../../utils/blockPreviewMessages";
import type { PreviewTheme } from "../../utils/blockPreview";
import type {
  MockupCategory,
  MockupModule,
  MockupPageState,
  MockupSettings,
} from "../../utils/mockup";
import {
  mockupPageIcon,
  type MockupSidebarExtras,
} from "../../utils/mockupFrame";
import {
  overviewSectionKey,
  type OverviewSectionTitle,
} from "../../utils/mockupOverviewSections";
import {
  frameTitleScale,
  OVERVIEW_FRAME_WIDTH,
  SECTION_LABEL_SCREEN_HEIGHT,
  sectionLabelScale,
  showsOpenButton,
  ZONE_LABEL_INSET,
  type OverviewSectionLabel,
} from "../../utils/mockupOverview";
import { shownCapture } from "../../utils/mockupCaptures";
import type { MockupBuiltRelation } from "../../utils/mockupBuilt";
import type { CanvasTool } from "../../../components/flow-canvas/useCanvasTool";
import { shownArrows } from "../../utils/mockupOverviewArrows";
import MockupCanvas from "./MockupCanvas.vue";
import MockupOverviewArrows from "./MockupOverviewArrows.vue";
import MockupOverviewFrameImage from "./MockupOverviewFrameImage.vue";
import MockupOverviewGrouping from "./MockupOverviewGrouping.vue";
import MockupOverviewSectionLabel from "./MockupOverviewSectionLabel.vue";
import MockupOverviewFrameTitle from "./MockupOverviewFrameTitle.vue";
import MockupOverviewMinimap from "./MockupOverviewMinimap.vue";
import MockupSelectionPill from "./MockupSelectionPill.vue";
import MockupOverviewSlot from "./MockupOverviewSlot.vue";
import MockupPinLayer from "./MockupPinLayer.vue";
import MockupSyncButton from "./MockupSyncButton.vue";

/**
 * The Overview: every page of the mockup side by side, each a frame at its
 * real size with its title and its open comments above it, on the mockup's
 * canvas (`MockupCanvas`, whose shared input handler reads no keys: the
 * viewer's own key handler does): a two-finger scroll or a wheel pans, Ctrl
 * or ⌘ and the wheel or a pinch zooms around the pointer, a left drag pans
 * while the toolbar's Hand is chosen or Space is held, and so does a
 * middle-button drag. The arrow keys pan too. The minimap sits in its bottom
 * right corner while `hasMinimap`, and Group by in its top right one. By
 * category, a mockup with sections lays each section's frames out in rows of
 * their own, under the section's title; by domain, each section is a zone
 * with a border, and each object in it one column of frames. Each page is
 * drawn live once and captured as an image, which its frame shows from then on, so no page ever
 * goes blank: a frame shows the page's image until its live drawing covers it,
 * and a page never captured shows a grey outline of its blocks. The picked
 * page, and the frames in view while they are wide enough to read, are drawn
 * live. Every frame draws its pins, over its image or its live drawing,
 * and the Comment tool adds to them. Nothing is edited
 * here. While the Hand is on, a click picks and opens nothing. A frame
 * hovered, or picked with a click, is outlined. The picked frame shows Open
 * in its bottom right corner at every zoom, and a hovered one that is not
 * picked shows it from the zoom {@link showsOpenButton} allows. Open opens
 * the page, as a double-click on a frame or Enter on it focused do at every
 * zoom; a single click only picks. Under Open, a page that differs from its
 * built page shows Sync from build. While a page is picked, or isolated, a
 * pill at the top names it with Open in builder and Focus, which isolates it:
 * only it and the pages its arrows reach stay, where they were, the camera
 * fitted on them, until Show all pages or Escape brings every page back.
 * One arrow joins two pages that link, with a head at each end when they
 * link both ways, and a dotted one joins a parent to a sub-page it does not
 * link to. It runs at right angles around the other frames, under the label
 * of the button that makes it when one does. Every arrow shows at all times,
 * a thin line with a small head under the frames and their titles. While a page is picked, its arrows light up
 * over the titles, the pages at their other end are outlined, and the other
 * arrows fade; a hover lights none. They are laid out once per layout, in
 * the frames' own pixels, so a pan or a zoom moves them with the frames. A
 * pan or a zoom redraws none of this: the camera is written straight onto
 * the canvas, as a
 * transform, the dot grid and the CSS custom property `--dms-zoom`, which
 * the pieces drawn at their own size on the screen scale by, and
 * `--dms-title-scale` and `--dms-section-scale`, which the titles of the
 * frames and of the sections do. It stays mounted
 * while a page is open, hidden, with its live frames booted and holding their
 * pages, and takes the focus again when it shows.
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
  /** Each page that copies or extends a built page, by id: Sync from build shows under Open on each, and the title warns when the page differs from it. */
  built: ReadonlyMap<string, MockupBuiltRelation>;
  /** The page being synced from its built page, while one is. */
  syncing?: string;
}>();

const emit = defineEmits<{ open: [page: string]; sync: [page: string] }>();

const { t } = useI18n();
const canvas = useTemplateRef<InstanceType<typeof MockupCanvas>>("canvas");
const hovered = ref<string>();
const picked = computed(() => props.overview.picked.value);
/** Whether the frames are large enough for Open to show on a hovered frame: it changes only as the zoom crosses the threshold, so a zoom redraws no frame otherwise. The picked frame shows Open at any zoom. */
const isOpenShown = computed(() =>
  showsOpenButton(props.overview.camera.value.zoom),
);

/** Draws a frame's title at its own size on the screen while the row gap holds it: one frame wide, above it. */
const labelStyle = {
  width: `calc(${OVERVIEW_FRAME_WIDTH}px / var(--dms-title-scale, 1))`,
  transform: "scale(var(--dms-title-scale, 1))",
  transformOrigin: "bottom left",
};
/** Draws a section's title at its own size on the screen, above its first row's page titles, and inside its zone when it has one. */
function sectionStyle({
  y,
  width,
  zone,
}: OverviewSectionLabel<OverviewSectionTitle>) {
  const scale = zone
    ? `min(var(--dms-section-scale, 1), ${(y - zone.y) / (SECTION_LABEL_SCREEN_HEIGHT + ZONE_LABEL_INSET)})`
    : "var(--dms-section-scale, 1)";
  return {
    width: `calc(${width}px / ${scale})`,
    transform: `scale(${scale})`,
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

/** The title of the page `id` is a sub-page of, which its frame's title names first: not by domain, where it heads the column. */
function parentTitle(id: string): string | undefined {
  if (props.overview.grouping.value === "domain") return undefined;
  const parent = pageById.value.get(id)?.parent;
  return parent === undefined ? undefined : pageById.value.get(parent)?.title;
}

function rectStyle(rect: PreviewRect) {
  return {
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  };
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
    <template
      v-for="entry in overview.labels.value"
      :key="overviewSectionKey(entry.label)"
    >
      <div
        v-if="entry.zone"
        class="dms-overview-zone bg-default/50 border-default pointer-events-none absolute"
        :style="rectStyle(entry.zone)"
        :data-dms-mockup-overview-zone="overviewSectionKey(entry.label)"
      />
    </template>
    <MockupOverviewArrows :arrows="quietArrows" layer="quiet" />
    <div
      v-for="frame in overview.frames.value"
      :key="frame.id"
      class="dms-overview-frame absolute rounded-md outline-none"
      :style="rectStyle(frame.rect)"
      role="button"
      tabindex="0"
      :aria-label="
        t('dms.mockup.overview_open', {
          title: pageById.get(frame.id)?.title ?? frame.id,
        })
      "
      :data-dms-mockup-overview-frame="frame.id"
      :data-live="live.has(frame.id) || undefined"
      :data-picked="picked === frame.id || undefined"
      :data-linked="linked.has(frame.id) || undefined"
      @mousedown.prevent
      @click="overview.pick(frame.id)"
      @dblclick="emit('open', frame.id)"
      @keydown.enter.prevent="emit('open', frame.id)"
      @focus="focusFrame(frame.id)"
      @pointerenter="hovered = frame.id"
      @pointerleave="hovered = undefined"
    >
      <div class="absolute bottom-full left-0" :style="labelStyle">
        <MockupOverviewFrameTitle
          :page="pageById.get(frame.id)"
          :icon="iconById.get(frame.id)"
          :parent-title="parentTitle(frame.id)"
          :open-comments="pins.openByPage.value.get(frame.id)"
          :built="built.get(frame.id)"
          :is-stale="stale.has(frame.id)"
        />
      </div>
      <MockupOverviewFrameImage
        :capture="
          shownCapture(
            overview.captures.value,
            frame.id,
            scheme,
            overview.captureKeys.value.get(frame.id),
          )
        "
        :current-key="overview.captureKeys.value.get(frame.id)"
        :blocks="blocksById.get(frame.id) ?? []"
        :icon="pageById.get(frame.id)?.icon"
      />
      <div
        v-if="picked === frame.id || (isOpenShown && hovered === frame.id)"
        class="dms-overview-open-corner pointer-events-none absolute inset-0 z-20 flex items-end justify-end"
      >
        <div class="dms-overview-open flex flex-col items-end gap-1.5">
          <UButton
            size="sm"
            icon="i-ph-arrow-square-out"
            class="pointer-events-auto shadow-md"
            tabindex="-1"
            data-dms-mockup-overview-open
            @click="emit('open', frame.id)"
          >
            {{ t("dms.mockup.overview_open_button") }}
          </UButton>
          <MockupSyncButton
            :relation="built.get(frame.id)"
            :is-syncing="syncing === frame.id"
            :is-busy="syncing !== undefined"
            size="sm"
            color="neutral"
            variant="outline"
            class="bg-default pointer-events-auto shadow-md"
            tabindex="-1"
            data-dms-mockup-overview-sync
            @sync="emit('sync', frame.id)"
          />
        </div>
      </div>
    </div>
    <div
      v-for="entry in overview.labels.value"
      :key="overviewSectionKey(entry.label)"
      class="pointer-events-none absolute h-0"
      :style="{ left: `${entry.x}px`, top: `${entry.y}px` }"
      :data-dms-mockup-overview-section="overviewSectionKey(entry.label)"
    >
      <div class="absolute bottom-full left-0" :style="sectionStyle(entry)">
        <MockupOverviewSectionLabel
          :label="entry.label"
          :class="{ 'bg-muted': !entry.zone }"
        />
      </div>
    </div>
    <MockupOverviewArrows :arrows="litArrows" layer="lit" />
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
      />
      <MockupOverviewGrouping
        v-if="overview.isOpen.value && overview.frames.value.length"
        class="absolute top-13.25 right-4 z-40"
        :grouping="overview.grouping.value"
        @group="overview.group"
      />
      <MockupOverviewMinimap
        v-if="hasMinimap && overview.isOpen.value"
        class="absolute right-4 bottom-4 z-50"
        :canvas="overview"
      />
    </template>
  </MockupCanvas>
</template>

<style scoped>
.dms-overview-zone {
  border-width: var(--dms-line);
  border-radius: calc(var(--dms-line) * 8);
}

.dms-overview-open-corner {
  padding: calc(var(--dms-line) * 12);
}

.dms-overview-open {
  transform: scale(calc(1 / var(--dms-zoom, 1)));
  transform-origin: bottom right;
}

.dms-overview-frame::before,
.dms-overview-frame::after {
  content: "";
  position: absolute;
  pointer-events: none;
  border-radius: inherit;
  border-style: solid;
}

.dms-overview-frame::before {
  inset: calc(var(--dms-line) * -1);
  border-width: var(--dms-line);
  border-color: var(--ui-border);
}

.dms-overview-frame::after {
  display: none;
}

.dms-overview-frame:hover::before,
.dms-overview-frame[data-picked]::before {
  inset: calc(var(--dms-line) * -2);
  border-width: calc(var(--dms-line) * 2);
  border-color: var(--ui-primary);
}

.dms-overview-frame[data-linked] {
  outline: calc(var(--dms-line) * 2) dashed var(--ui-primary);
  outline-offset: calc(var(--dms-line) * 4);
}

.dms-overview-frame:focus-visible::before {
  inset: calc(var(--dms-line) * -4);
  border-width: calc(var(--dms-line) * 4);
  border-color: var(--ui-bg-muted);
}

.dms-overview-frame:focus-visible::after {
  display: block;
  inset: calc(var(--dms-line) * -6);
  border-width: calc(var(--dms-line) * 2);
  border-color: var(--ui-primary);
}
</style>
