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
import type { MockupOverview } from "../../composables/block-preview/useMockupOverview";
import type { MockupPins } from "../../composables/block-preview/useMockupPins";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import type {
  MockupCategory,
  MockupDataMode,
  MockupModule,
  MockupPageState,
  MockupSettings,
} from "../../utils/mockup";
import { dotGridStyle } from "../../utils/dotGrid";
import { mockupPageIcon } from "../../utils/mockupFrame";
import { overviewSectionKey } from "../../utils/mockupOverviewSections";
import {
  ARROW_PAN_FAST_PX,
  ARROW_PAN_PX,
  MIDDLE_BUTTON,
  OVERVIEW_FRAME_WIDTH,
  PAN_DIRECTIONS,
  sectionLabelScale,
  showsOpenButton,
  wheelPixels,
  wheelZoomFactor,
} from "../../utils/mockupOverview";
import { readsRealData } from "../../utils/mockupRealData";
import { isFieldKey } from "../../utils/mockupShortcuts";
import { overviewArrows, shownArrows } from "../../utils/mockupOverviewArrows";
import MockupOverviewArrows from "./MockupOverviewArrows.vue";
import MockupOverviewFrameImage from "./MockupOverviewFrameImage.vue";
import MockupOverviewSectionLabel from "./MockupOverviewSectionLabel.vue";
import MockupPageLayoutLabel from "./MockupPageLayoutLabel.vue";
import MockupOverviewSlot from "./MockupOverviewSlot.vue";
import MockupPinLayer from "./MockupPinLayer.vue";

/**
 * The Overview: every page of the mockup side by side, each a frame at its
 * real size with its title and its open comments above it, on a canvas that
 * pans with Space and a drag, a middle-button drag, the wheel or the arrow
 * keys, and zooms around the pointer with Ctrl or ⌘ and the wheel, or a
 * pinch. A mockup with sections lays each section's frames out in rows of
 * their own, under the section's title. Each page is drawn live once and
 * captured as an image, which its frame shows from then on, so no page ever
 * goes blank: a frame shows the page's image until its live drawing covers it,
 * and a page never captured shows a grey outline of its blocks. The picked
 * page, and the frames in view while they are wide enough to read, are drawn
 * live. Every frame draws its pins, over its image or its live drawing,
 * and the Comment tool adds to them. Nothing is edited
 * here. A frame hovered, or picked with a click, is outlined and, from
 * the zoom {@link showsOpenButton} allows, shows Open in its bottom
 * right corner, which opens its page, as a double-click on it or Enter on it
 * focused do at every zoom.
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
  pages: readonly MockupPageState[];
  /** The sidebar's sections. */
  categories: readonly MockupCategory[];
  /** The modules under the app's menu. */
  modules: readonly MockupModule[];
  /** The dashboard's real settings, which a page in the settings layout lists beside it. */
  settings?: MockupSettings;
  /** The mockup's title, which each preview's top bar shows when a page has none. */
  navigationTitle: string;
  /** The developer's Real data choice, if any: each page draws by it. */
  dataMode?: MockupDataMode;
}>();

const emit = defineEmits<{ open: [page: string] }>();

const { t } = useI18n();
const viewport = useTemplateRef<HTMLElement>("viewport");
const isSpaceHeld = ref(false);
const hovered = ref<string>();
const picked = computed(() => props.overview.picked.value);
const panning = ref<{ pointerId: number; x: number; y: number }>();
/** Whether the frames are large enough for Open: it changes only as the zoom crosses the threshold, so a zoom redraws no frame otherwise. */
const isOpenShown = computed(() =>
  showsOpenButton(props.overview.camera.value.zoom),
);

const world = useTemplateRef<HTMLElement>("world");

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
/** The id of the page the frame's page extends, none for a page the spec adds. */
function extendedTarget(id: string): string | undefined {
  const place = pageById.value.get(id)?.place;
  return place?.kind === "extension" ? place.target : undefined;
}
const iconById = computed(
  () =>
    new Map(
      props.pages.map((page, index) => [page.id, mockupPageIcon(page, index)]),
    ),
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
/** Whether the page `id` has no capture for the way it draws now, and no failed try for it. */
function wantsCapture(id: string): boolean {
  const key = props.overview.captureKeys.value.get(id);
  return key !== undefined && props.overview.needsCapture(id, key);
}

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

function onWheel(event: WheelEvent): void {
  event.preventDefault();
  const box = viewport.value?.getBoundingClientRect();
  const moved = wheelPixels(event, {
    width: box?.width ?? 0,
    height: box?.height ?? 0,
  });
  if (event.ctrlKey || event.metaKey) {
    props.overview.zoomBy(wheelZoomFactor(moved.y), {
      x: event.clientX,
      y: event.clientY,
    });
  } else {
    props.overview.panBy(-moved.x, -moved.y);
  }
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
  const isPan =
    event.button === MIDDLE_BUTTON || (event.button === 0 && isSpaceHeld.value);
  if (!isPan) return;
  event.preventDefault();
  viewport.value?.setPointerCapture?.(event.pointerId);
  panning.value = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
  };
}

function onPointerMove(event: PointerEvent): void {
  const from = panning.value;
  if (!from || from.pointerId !== event.pointerId) return;
  props.overview.panBy(event.clientX - from.x, event.clientY - from.y);
  panning.value = { ...from, x: event.clientX, y: event.clientY };
}

function stopPanning(event: PointerEvent): void {
  if (panning.value?.pointerId === event.pointerId) panning.value = undefined;
}

function onKeydown(event: KeyboardEvent): void {
  const direction = PAN_DIRECTIONS.get(event.key);
  if (!direction || isFieldKey(event.target) || event.altKey) return;
  event.preventDefault();
  const distance = event.shiftKey ? ARROW_PAN_FAST_PX : ARROW_PAN_PX;
  props.overview.panBy(direction[0] * distance, direction[1] * distance);
}

function onSpace(event: KeyboardEvent): void {
  if (!props.overview.isOpen.value) return;
  if (event.code !== "Space" || isFieldKey(event.target)) return;
  event.preventDefault();
  isSpaceHeld.value = event.type === "keydown";
}

function releaseSpace(): void {
  isSpaceHeld.value = false;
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
  viewport.value?.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onSpace);
  window.addEventListener("keyup", onSpace);
  window.addEventListener("blur", releaseSpace);
  viewport.value?.focus({ preventScroll: true });
});

onBeforeUnmount(() => {
  viewport.value?.removeEventListener("wheel", onWheel);
  window.removeEventListener("keydown", onSpace);
  window.removeEventListener("keyup", onSpace);
  window.removeEventListener("blur", releaseSpace);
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
    @pointermove="onPointerMove"
    @pointerup="stopPanning"
    @pointercancel="stopPanning"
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
          <div class="flex items-center gap-2 overflow-hidden pb-2 text-sm">
            <UIcon
              v-if="iconById.get(frame.id)"
              :name="iconById.get(frame.id)"
              class="text-muted size-3.5 shrink-0"
              data-dms-mockup-overview-title-icon
            />
            <span
              v-if="parentTitle(frame.id)"
              class="text-dimmed truncate"
              data-dms-mockup-overview-parent
            >
              {{ parentTitle(frame.id) }} ›
            </span>
            <span
              class="text-muted max-w-full shrink-0 truncate font-medium"
              data-dms-mockup-overview-title
            >
              {{ pageById.get(frame.id)?.title }}
            </span>
            <MockupPageLayoutLabel :layout="pageById.get(frame.id)?.layout" />
            <code
              v-if="extendedTarget(frame.id)"
              class="text-dimmed min-w-0 truncate text-[11px]"
              data-dms-mockup-overview-target
            >
              {{
                t("dms.mockup.overview_extends", {
                  target: extendedTarget(frame.id),
                })
              }}
            </code>
            <UIcon
              v-if="pageById.get(frame.id)?.menu === false"
              name="i-ph-eye-slash"
              class="text-dimmed size-3.5 shrink-0"
              :aria-label="t('dms.mockup.page_hidden')"
              data-dms-mockup-overview-hidden
            />
            <span
              v-if="pins.openByPage.value.get(frame.id)"
              class="bg-primary text-inverted flex shrink-0 items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-semibold"
              :aria-label="
                t(
                  'dms.mockup.open_comments',
                  { count: pins.openByPage.value.get(frame.id) },
                  pins.openByPage.value.get(frame.id) ?? 0,
                )
              "
              :data-dms-mockup-overview-count="frame.id"
            >
              <UIcon name="i-ph-chat-circle-dots-fill" class="size-3" />
              {{ pins.openByPage.value.get(frame.id) }}
            </span>
          </div>
        </div>
        <MockupOverviewFrameImage
          :capture="overview.captures.value.get(frame.id)"
          :current-key="overview.captureKeys.value.get(frame.id)"
          :blocks="blocksById.get(frame.id) ?? []"
          :icon="pageById.get(frame.id)?.icon"
        />
        <div
          v-if="isOpenShown && (hovered === frame.id || picked === frame.id)"
          class="dms-overview-open-corner pointer-events-none absolute inset-0 z-20 flex items-end justify-end"
        >
          <UButton
            size="sm"
            icon="i-ph-arrow-square-out"
            class="dms-overview-open pointer-events-auto shadow-md"
            tabindex="-1"
            data-dms-mockup-overview-open
            @click="emit('open', frame.id)"
          >
            {{ t("dms.mockup.overview_open_button") }}
          </UButton>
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
            :real-data="readsRealData(slot.page, dataMode)"
            :height="slot.frame.rect.height"
            :capture-key="overview.captureKeys.value.get(slot.page.id) ?? ''"
            :wants-capture="wantsCapture(slot.page.id)"
            :is-moving="overview.isMoving"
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
      v-if="isSpaceHeld || panning"
      class="absolute inset-0 z-40"
      :class="panning ? 'cursor-grabbing' : 'cursor-grab'"
      data-dms-mockup-overview-pan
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

.dms-overview-frame {
  box-shadow: 0 0 0 var(--dms-line) var(--ui-border);
}

.dms-overview-frame:hover,
.dms-overview-frame[data-picked] {
  box-shadow: 0 0 0 calc(var(--dms-line) * 2) var(--ui-primary);
}

.dms-overview-frame[data-linked] {
  outline: calc(var(--dms-line) * 2) dashed var(--ui-primary);
  outline-offset: calc(var(--dms-line) * 4);
}

.dms-overview-frame:focus-visible {
  box-shadow:
    0 0 0 calc(var(--dms-line) * 4) var(--ui-bg-muted),
    0 0 0 calc(var(--dms-line) * 6) var(--ui-primary);
}
</style>
