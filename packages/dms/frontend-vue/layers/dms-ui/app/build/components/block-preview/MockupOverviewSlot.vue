<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  shallowRef,
  useTemplateRef,
  watch,
  type Ref,
} from "vue";
import { useTimeoutFn } from "@vueuse/core";
import type { OverviewReport } from "../../composables/block-preview/useMockupOverview";
import { usePreviewFrame } from "../../composables/block-preview/usePreviewFrame";
import {
  previewInspectMessage,
  previewMinHeightMessage,
  previewVariablesMessage,
  type PreviewVariables,
} from "../../utils/blockPreviewMessages";
import type { PreviewTheme } from "../../utils/blockPreview";
import type {
  MockupCategory,
  MockupModule,
  MockupPageState,
  MockupSettings,
} from "../../utils/mockup";
import {
  mockupNavigation,
  mockupPageRender,
  mockupRenderScope,
  withRenderData,
} from "../../utils/mockupFrame";
import {
  fixturesForRender,
  useFixtureBatches,
  useFixtureFailureReport,
} from "../../composables/block-preview/useFixtureBatches";
import {
  OVERVIEW_FRAME_WIDTH,
  OVERVIEW_MIN_HEIGHT,
} from "../../utils/mockupOverview";
import { mockupDataTree, mockupPreviewPath } from "../../utils/mockupRealData";

/**
 * One live frame of the Overview: the real `/dms-preview`, on the mockup's
 * fixtures or, for a page on real data, its live routes, drawing `page` at
 * the desktop width and its full height, at least a desktop window's. The
 * iframe stays when `page` changes and redraws in place, so the Overview
 * moves a few iframes around instead of booting one per page. It reports the
 * page's height and where its blocks sit, for the frame's size and its pins,
 * and says once it booted, which lets the next iframe of the Overview boot:
 * on its preview's first `ready`, or after a while without one, so a preview
 * that fails does not hold the others back. The iframe stays invisible until
 * its preview reported the page it was handed laid out, in a layout that
 * names the render it was last handed, so a slot that moves to another page
 * never shows a blank frame, or the page it drew before, over the new frame:
 * the frame's image shows meanwhile. Once the page is drawn for
 * `captureKey`, and while the camera rests, a page that `wantsCapture` has
 * its preview draw it to an image, which the slot hands up; a capture the
 * iframe was asked to draw another page during is dropped, since it may show
 * that page. The pointer never reaches the iframe: the canvas pans and
 * zooms, and the frame around it opens the page. The iframe is a compositing
 * layer of its own: without it, every move of the canvas has the browser
 * sort the painted pieces of every live page into layers again, about 26 ms
 * a frame with ten pages, where the layer only moves on the screen.
 */
const props = defineProps<{
  page: MockupPageState;
  /** Every page of the mockup, for the preview's sidebar. */
  pages: readonly MockupPageState[];
  /** The sidebar's sections. */
  categories: readonly MockupCategory[];
  /** The modules under the app's menu. */
  modules: readonly MockupModule[];
  /** The dashboard's real settings, which a page in the settings layout lists beside it. */
  settings?: MockupSettings;
  /** The mockup's title, at the top of the sidebar. */
  title: string;
  /** Whether `page` is drawn on its live routes, with its live tree. */
  realData: boolean;
  /** The frame's height, in the page's own pixels. */
  height: number;
  /** What `page` is drawn from, which a capture of it is current for. */
  captureKey: string;
  /** Whether `page` has no capture for `captureKey` yet, nor a failed try. */
  wantsCapture: boolean;
  /** Whether the camera is moving: a capture waits for it to rest. */
  isMoving: Readonly<Ref<boolean>>;
  /** The CSS variables the page is drawn with, over the stylesheet's; a change is posted without drawing the page again. */
  variables: PreviewVariables;
  /** Light or dark, the canvas's scheme, for a page that names none. */
  scheme: PreviewTheme;
  /** Whether the Overview is on screen: while it is not, the slot keeps its iframe and the page it holds, and draws and captures nothing until it is. */
  isActive: boolean;
}>();

const emit = defineEmits<{
  report: [page: string, report: OverviewReport];
  booted: [];
  /** The preview drew `page` for `key` to `image`. */
  capture: [page: string, key: string, image: Blob];
  /** The preview could not draw `page` for `key` to an image. */
  captureFailed: [page: string, key: string];
}>();

const BOOT_TIMEOUT_MS = 15_000;

/** How long a page handed to the preview has to be laid out before its capture counts as failed, so a page that never draws does not hold the slot. */
const DRAW_TIMEOUT_MS = 30_000;

const { t } = useI18n();
const frame = useTemplateRef<HTMLIFrameElement>("frame");

const navigation = computed(() =>
  mockupNavigation({
    title: props.title,
    categories: props.categories,
    pages: props.pages,
    active: props.page.id,
    modules: props.modules,
    settings: props.settings,
  }),
);

/** The page and key this slot last handed its preview to draw, and what its preview last reported laid out. */
interface Drawing {
  page: string;
  key: string;
  /** The render that asked for it: only a layout that names it answers it. */
  render: number;
}

const drawn = shallowRef<Drawing>();
let asked: Drawing | undefined;
/** Counts the renders the preview is handed, and its replacements: a capture asked before another is stale when it answers. */
let renders = 0;
let isCapturing = false;

const isDrawn = computed(() => drawn.value?.page === props.page.id);

function reset(): void {
  renders += 1;
  asked = undefined;
  drawn.value = undefined;
}

const drawTimeout = useTimeoutFn(
  () => {
    if (asked && props.wantsCapture) {
      emit("captureFailed", asked.page, asked.key);
    }
  },
  DRAW_TIMEOUT_MS,
  { immediate: false },
);

const batches = useFixtureBatches(useAuthFetch().$authFetch);
const reportFailure = useFixtureFailureReport();

async function sync(): Promise<void> {
  const { page } = props;
  renders += 1;
  const render = renders;
  asked = { page: page.id, key: props.captureKey, render };
  drawTimeout.start();
  const read = await fixturesForRender(batches, page, undefined, reportFailure);
  if (render !== renders || page !== props.page || !read) return;
  const { fixtures } = read;
  const tree = mockupDataTree(page, props.realData);
  bridge.post({
    ...withRenderData(
      mockupPageRender(page, tree, navigation.value, props.scheme),
      {
        scope: mockupRenderScope(page.id, undefined, props.realData, tree),
        fixtures,
      },
    ),
    renderId: render,
  });
  bridge.post(previewInspectMessage(true));
  bridge.post(previewMinHeightMessage(OVERVIEW_MIN_HEIGHT));
}

const src = computed(() => mockupPreviewPath(props.realData, "overview"));

const fallback = useTimeoutFn(() => emit("booted"), BOOT_TIMEOUT_MS);

let isBehind = false;
/** The variables the key was last read with: a key that moved with them alone draws nothing again, since the frame takes them by message. */
let postedVariables = props.variables;

/** Hands the preview its page now, or once the Overview is on screen again if it is not: a hidden Overview draws nothing. */
function syncWhenActive(): void {
  if (props.isActive) {
    isBehind = false;
    void sync();
    return;
  }
  isBehind = true;
}

const bridge = usePreviewFrame({
  frame,
  onReady: () => {
    fallback.stop();
    emit("booted");
    bridge.post(previewVariablesMessage(props.variables));
    syncWhenActive();
  },
  onSelect: () => undefined,
  onLayout: (blocks, renderId) => {
    if (asked && renderId !== asked.render) return;
    emit("report", props.page.id, { blocks, height: bridge.height.value });
    if (asked) {
      drawn.value = asked;
      drawTimeout.stop();
    }
  },
});

/** Has the preview draw the page it shows to an image, once it is drawn for the key it is now, the camera rests and the page has no image for it. */
function askCapture(): void {
  const shown = drawn.value;
  if (
    isCapturing ||
    !props.isActive ||
    props.isMoving.value ||
    !props.wantsCapture ||
    shown?.page !== props.page.id ||
    shown.key !== props.captureKey
  ) {
    return;
  }
  isCapturing = true;
  const asking = renders;
  const { page, key } = shown;
  bridge
    .capture()
    .then(
      (image) => {
        if (asking === renders) emit("capture", page, key, image);
      },
      () => {
        if (asking === renders) emit("captureFailed", page, key);
      },
    )
    .finally(() => {
      isCapturing = false;
      askCapture();
    });
}

watch(
  [() => props.page, () => props.realData, () => props.captureKey, navigation],
  ([page, realData, , shown], [lastPage, lastRealData, , lastShown]) => {
    const isVariablesOnly =
      props.variables !== postedVariables &&
      page === lastPage &&
      realData === lastRealData &&
      shown === lastShown;
    postedVariables = props.variables;
    if (!isVariablesOnly) syncWhenActive();
  },
);
watch(
  () => props.isActive,
  (isActive) => {
    if (isActive && isBehind) syncWhenActive();
  },
);
watch(
  () => props.variables,
  (variables) => bridge.post(previewVariablesMessage(variables)),
);
watch(
  [
    drawn,
    () => props.captureKey,
    () => props.wantsCapture,
    () => props.isMoving.value,
    () => props.isActive,
  ],
  askCapture,
);
watch(frame, reset);
onBeforeUnmount(reset);
watch(bridge.height, (height) => {
  if (height !== undefined) emit("report", props.page.id, { height });
});
</script>

<template>
  <iframe
    ref="frame"
    :key="src"
    class="bg-default pointer-events-none block rounded-md border-0 will-change-transform"
    :class="{ invisible: !isDrawn }"
    :src="src"
    :style="{ width: `${OVERVIEW_FRAME_WIDTH}px`, height: `${height}px` }"
    :title="t('dms.mockup.thumbnail_title', { name: page.title })"
    tabindex="-1"
    aria-hidden="true"
    :data-drawn="isDrawn ? page.id : undefined"
    data-dms-mockup-overview-preview
  />
</template>
