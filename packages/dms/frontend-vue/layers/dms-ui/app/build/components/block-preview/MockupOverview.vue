<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import { overviewCamera } from "../../composables/block-preview/mockupCanvasCameras";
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
import { dotGridStyle } from "../../utils/dotGrid";
import {
  mockupPageIcon,
  type MockupSidebarExtras,
} from "../../utils/mockupFrame";
import { overviewSectionKey } from "../../utils/mockupOverviewSections";
import {
  ARROW_PAN_FAST_PX,
  ARROW_PAN_PX,
  OVERVIEW_FRAME_WIDTH,
  PAN_DIRECTIONS,
  sectionLabelScale,
  showsOpenButton,
} from "../../utils/mockupOverview";
import { shownCapture } from "../../utils/mockupCaptures";
import type { MockupBuiltRelation } from "../../utils/mockupBuilt";
import { isFieldKey } from "../../../components/flow-canvas/canvasKeys";
import { useCanvasInput } from "../../../components/flow-canvas/useCanvasInput";
import type { CanvasTool } from "../../../components/flow-canvas/useCanvasTool";
import { overviewArrows, shownArrows } from "../../utils/mockupOverviewArrows";
import MockupOverviewArrows from "./MockupOverviewArrows.vue";
import MockupOverviewFrameImage from "./MockupOverviewFrameImage.vue";
import MockupOverviewSectionLabel from "./MockupOverviewSectionLabel.vue";
import MockupOverviewFrameTitle from "./MockupOverviewFrameTitle.vue";
import MockupOverviewMinimap from "./MockupOverviewMinimap.vue";
import MockupOverviewSlot from "./MockupOverviewSlot.vue";
import MockupPinLayer from "./MockupPinLayer.vue";
import MockupSyncButton from "./MockupSyncButton.vue";

/**
 * The Overview: every page of the mockup side by side, each a frame at its
 * real size with its title and its open comments above it, on a canvas the
 * shared input handler drives (`useCanvasInput`, without keys: the viewer's
 * own key handler reads them): a two-finger scroll or a wheel pans, Ctrl or ⌘
 * and the wheel or a pinch zooms around the pointer, a left drag pans while
 * the toolbar's Hand is chosen or Space is held, and so does a middle-button
 * drag. The arrow keys pan too. The minimap sits in its bottom right corner
 * while `hasMinimap`. A mockup with sections lays each section's frames out in rows of
 * their own, under the section's title. Each page is drawn live once and
 * captured as an image, which its frame shows from then on, so no page ever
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
 * built page shows Sync from build.
 * One arrow joins two pages that link, with a head at each end when they
 * link both ways, and a dotted one joins a parent to a sub-page it does not
 * link to. Every arrow shows at all times, quiet and dashed under the frames
 * and their titles. While a page is hovered or picked, its arrows light up,
 * solid and over the titles, the pages at their other end are outlined, and
 * the other arrows dim. They are laid out once per layout, in the frames' own
 * pixels, so a pan or a zoom moves them with the frames. A pan or a zoom
 * redraws none of this: the camera is written straight onto the canvas, as a
 * transform, the dot grid and the CSS custom property `--dms-zoom`, which
 * the pieces drawn at their own size on the screen scale by. It stays mounted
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
const viewport = useTemplateRef<HTMLElement>("viewport");
const hovered = ref<string>();
const picked = computed(() => props.overview.picked.value);
/** Whether the frames are large enough for Open to show on a hovered frame: it changes only as the zoom crosses the threshold, so a zoom redraws no frame otherwise. The picked frame shows Open at any zoom. */
const isOpenShown = computed(() =>
  showsOpenButton(props.overview.camera.value.zoom),
);

const world = useTemplateRef<HTMLElement>("world");
const input = useCanvasInput({
  target: viewport,
  camera: overviewCamera(props.overview),
  tool: props.tool,
  hasKeys: false,
});

/** Draws a label at its own size on the screen, however far the canvas is zoomed out: one frame wide, above it. */
const labelStyle = {
  width: `calc(${OVERVIEW_FRAME_WIDTH}px * var(--dms-zoom, 1))`,
  transform: "scale(calc(1 / var(--dms-zoom, 1)))",
  transformOrigin: "bottom left",
};
/** Draws a section's title at its own size on the screen, above its first row's page titles. */
const sectionStyle = {
  width: `calc(${OVERVIEW_FRAME_WIDTH * 2}px / var(--dms-section-scale, 1))`,
  transform: "scale(var(--dms-section-scale, 1))",
  transformOrigin: "bottom left",
};

let drawnZoom: number | undefined;

/**
 * Writes the camera onto the elements it moves, and onto nothing the template
 * draws: the world's transform, the dot grid behind it, and, when the zoom
 * changed, `--dms-zoom` and the scale of a section's title for the CSS that
 * keeps the pieces at their screen size. A pan costs these writes alone.
 */
function drawCamera(): void {
  const element = world.value;
  const canvas = viewport.value;
  if (!element || !canvas) return;
  const { x, y, zoom } = props.overview.camera.value;
  element.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
  Object.assign(canvas.style, dotGridStyle({ x, y, zoom }));
  if (zoom === drawnZoom) return;
  drawnZoom = zoom;
  element.style.setProperty("--dms-zoom", String(zoom));
  element.style.setProperty(
    "--dms-section-scale",
    String(sectionLabelScale(zoom)),
  );
}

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

const arrows = computed(() =>
  overviewArrows(props.overview.frames.value, props.pages),
);
const focus = computed(() => hovered.value ?? picked.value);
const shown = computed(() => shownArrows(arrows.value, focus.value));
const quietArrows = computed(() =>
  shown.value.filter((arrow) => arrow.emphasis !== "focused"),
);
const litArrows = computed(() =>
  shown.value.filter((arrow) => arrow.emphasis === "focused"),
);
/** The pages at the other end of the arrows of the page in focus, which are marked as it is. */
const linked = computed(
  () =>
    new Set(
      litArrows.value.map((arrow) =>
        arrow.from === focus.value ? arrow.to : arrow.from,
      ),
    ),
);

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
    target === viewport.value ||
    (target instanceof Element &&
      target.closest("[data-dms-mockup-overview-frame]") !== null)
  );
}

function onPointerDown(event: PointerEvent): void {
  if (isOnCanvas(event.target)) viewport.value?.focus({ preventScroll: true });
  if (event.target === viewport.value) props.overview.pick(undefined);
}

function onKeydown(event: KeyboardEvent): void {
  const direction = PAN_DIRECTIONS.get(event.key);
  if (!direction || isFieldKey(event.target) || event.altKey) return;
  event.preventDefault();
  const distance = event.shiftKey ? ARROW_PAN_FAST_PX : ARROW_PAN_PX;
  props.overview.panBy(direction[0] * distance, direction[1] * distance);
}

watch(viewport, (element) => props.overview.attach(element), {
  immediate: true,
});
watch(
  () => props.overview.isOpen.value,
  async (isOpen) => {
    if (!isOpen) return;
    await nextTick();
    viewport.value?.focus({ preventScroll: true });
  },
);
watch([() => props.overview.camera.value, viewport, world], drawCamera, {
  flush: "post",
  immediate: true,
});

onMounted(() => {
  viewport.value?.focus({ preventScroll: true });
});

onBeforeUnmount(() => {
  props.overview.attach(null);
});
</script>

<template>
  <div
    ref="viewport"
    tabindex="0"
    role="region"
    class="bg-muted touch-none overflow-clip outline-none select-none"
    :aria-label="t('dms.mockup.overview_canvas')"
    data-dms-mockup-overview
    @pointerdown="onPointerDown"
    @keydown="onKeydown"
  >
    <div
      ref="world"
      class="dms-overview-world absolute top-0 left-0 origin-top-left"
      data-dms-mockup-overview-world
    >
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
        class="pointer-events-none absolute left-0 h-0"
        :style="{ top: `${entry.y}px` }"
        :data-dms-mockup-overview-section="overviewSectionKey(entry.label)"
      >
        <div class="absolute bottom-full left-0" :style="sectionStyle">
          <MockupOverviewSectionLabel :label="entry.label" />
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
    </div>
    <div
      v-if="tool.isHand.value || input.isPanning.value"
      class="absolute inset-0 z-40"
      :class="input.isPanning.value ? 'cursor-grabbing' : 'cursor-grab'"
      data-dms-mockup-overview-pan
    />
    <MockupOverviewMinimap
      v-if="hasMinimap && overview.isOpen.value"
      class="absolute right-4 bottom-4 z-50"
      :overview="overview"
    />
  </div>
</template>

<style scoped>
.dms-overview-world {
  --dms-line: calc(1px / var(--dms-zoom, 1));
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
