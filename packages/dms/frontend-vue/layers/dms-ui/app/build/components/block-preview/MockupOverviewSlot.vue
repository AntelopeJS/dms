<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  shallowRef,
  useTemplateRef,
  watch,
  type Ref,
} from "vue";
import { until, useTimeoutFn } from "@vueuse/core";
import type { OverviewReport } from "../../composables/block-preview/useMockupOverview";
import type { PageDrawing } from "../../utils/mockupPageDrawing";
import { usePreviewFrame } from "../../composables/block-preview/usePreviewFrame";
import {
  previewHoldMessage,
  previewInspectMessage,
  previewMinHeightMessage,
  previewVariablesMessage,
  type PreviewVariables,
} from "../../utils/blockPreviewMessages";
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
  type MockupSidebarExtras,
} from "../../utils/mockupFrame";
import { withTenantFixtures } from "../../utils/mockupTenancy";
import {
  fixturesForRender,
  useFixtureBatches,
  useFixtureFailureReport,
} from "../../composables/block-preview/useFixtureBatches";
import {
  OVERVIEW_FRAME_WIDTH,
  OVERVIEW_MIN_HEIGHT,
} from "../../utils/mockupOverview";
import { mockupPreviewPath } from "../../utils/mockupPreview";

/**
 * One live frame of the Overview: the real `/dms-preview`, on the mockup's
 * fixtures, drawing `page` at the desktop width and its full height, at least a desktop window's. The
 * iframe stays when `page` changes and redraws in place, so the Overview
 * moves a few iframes around instead of booting one per page. It reports where
 * the page's blocks sit, for its pins, whether it shows the page, and the
 * page's height once the page is drawn and not before, and only while the
 * Overview is on screen, for the frame's size: the height the preview reports
 * while it lays out is a transient, which never resizes the frame,
 * and says once it booted, which lets the next iframe of the Overview boot:
 * on its preview's first `ready`, or after a while without one, so a preview
 * that fails does not hold the others back. The iframe says `data-drawn` once
 * its page is drawn, and `data-background` while it draws the scheme the
 * dashboard is not in, which it never shows. It stays invisible until
 * its preview said the page it was handed is drawn and final (its blocks have
 * their data, nothing is busy, nothing moves), in a message that names the
 * render it was last handed, so a slot that moves to another page never shows
 * a blank frame, a half-drawn one, or the page it drew before, over the new
 * frame: the frame's image shows meanwhile, and the live drawing that replaces
 * it is the same page. Once the page is drawn for
 * `drawing.key`, and while the camera rests, a page that `wantsCapture` has
 * its preview draw it to an image, which the slot hands up; a capture the
 * iframe was asked to draw another page during is dropped, since it may show
 * that page. The iframe shares the window's main thread, so while the camera
 * moves the slot hands its preview no page, and holds the capture under way
 * (a `hold` message) until the camera rests. The pointer never reaches the
 * iframe: the canvas pans and zooms, and the frame around it opens the page.
 * The iframe is a compositing layer of its own: without it, every move of
 * the canvas has the browser sort the painted pieces of every live page into
 * layers again, about 26 ms a frame with ten pages, where the layer only
 * moves on the screen.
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
  /** The mockup's name, which a tenant's fixture routes are under. */
  mockup: string;
  /** The tenant `page` is drawn as in SaaS mode, which reads its fixtures as that tenant; none in single-tenant mode. */
  tenant?: string;
  /** What the sidebar draws besides its menu: the spec's sketches and the workspace switcher. */
  sidebar: MockupSidebarExtras;
  /** The frame's height, in the page's own pixels. */
  height: number;
  /** The scheme `page` is drawn in, the key a capture of it is current for, and whether it has none yet; a background drawing is invisible. */
  drawing: PageDrawing;
  /** Whether the camera is moving: a capture waits for it to rest. */
  isMoving: Readonly<Ref<boolean>>;
  /** The CSS variables the page is drawn with, over the stylesheet's; a change is posted without drawing the page again. */
  variables: PreviewVariables;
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
    ...props.sidebar,
  }),
);

/** The page and key this slot last handed its preview to draw, and what its preview last reported drawn. */
interface Drawing {
  page: string;
  key: string;
  /** The render that asked for it: only a layout or a `drawn` that names it answers it. */
  render: number;
  /** The scope of that render, which the preview's `drawn` names too. */
  scope: string;
}

const drawn = shallowRef<Drawing>();
let asked: Drawing | undefined;
/** Counts the renders the preview is handed, and its replacements: a capture asked before another is stale when it answers. */
let renders = 0;
let isCapturing = false;

const isDrawn = computed(() => drawn.value?.page === props.page.id);

const drawTimeout = useTimeoutFn(
  () => {
    if (asked && props.drawing.wantsCapture) {
      emit("captureFailed", asked.page, asked.key);
    }
  },
  DRAW_TIMEOUT_MS,
  { immediate: false },
);

const batches = useFixtureBatches(useAuthFetch().$authFetch);
const reportFailure = useFixtureFailureReport();

async function sync(): Promise<void> {
  const { page, tenant } = props;
  renders += 1;
  const render = renders;
  const data = page.tree;
  const tree =
    tenant === undefined
      ? data
      : withTenantFixtures(data, props.mockup, tenant);
  const scope = mockupRenderScope(page.id, tenant, tree);
  asked = { page: page.id, key: props.drawing.key, render, scope };
  drawTimeout.start();
  const read = await fixturesForRender(batches, page, tenant, reportFailure);
  await until(props.isMoving).toBe(false);
  if (render !== renders || page !== props.page || !read) return;
  const { fixtures } = read;
  bridge.post({
    ...withRenderData(
      mockupPageRender(page, tree, navigation.value, props.drawing.scheme, {
        fixed: props.drawing.fixed,
      }),
      { scope, fixtures },
    ),
    renderId: render,
  });
  bridge.post(previewInspectMessage(true));
  bridge.post(previewMinHeightMessage(OVERVIEW_MIN_HEIGHT));
}

const src = mockupPreviewPath("overview");

const fallback = useTimeoutFn(() => emit("booted"), BOOT_TIMEOUT_MS);

let isBehind = false;
/** The variables the key was last read with: a key that moved with them alone, the design's fingerprint staying as it was, draws nothing again, since the frame takes them by message; the page it drew is then the page of the new key. */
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
    bridge.post(previewHoldMessage(props.isMoving.value));
    syncWhenActive();
  },
  onSelect: () => undefined,
  onLayout: (blocks, renderId, _items, content) => {
    if (asked && renderId !== asked.render) return;
    emit("report", props.page.id, { blocks, content });
  },
  onDrawn: (scope, renderId) => {
    if (!asked || scope !== asked.scope || renderId !== asked.render) return;
    drawn.value = asked;
    drawTimeout.stop();
  },
});

/** Has the preview draw the page it shows to an image, once it is drawn for the key it is now, the camera rests and the page has no image for it. */
function askCapture(): void {
  const shown = drawn.value;
  if (
    isCapturing ||
    !props.isActive ||
    props.isMoving.value ||
    !props.drawing.wantsCapture ||
    shown?.page !== props.page.id ||
    shown.key !== props.drawing.key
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
  [
    () => props.page,
    () => props.drawing.key,
    () => props.drawing.scheme,
    navigation,
    () => props.drawing.design,
  ],
  (
    [page, , scheme, shown, design],
    [lastPage, , lastScheme, lastShown, lastDesign],
  ) => {
    const isVariablesOnly =
      props.variables !== postedVariables &&
      page === lastPage &&
      scheme === lastScheme &&
      shown === lastShown &&
      design === lastDesign;
    postedVariables = props.variables;
    if (!isVariablesOnly) {
      syncWhenActive();
      return;
    }
    if (!asked) return;
    const isAnswered = drawn.value?.render === asked.render;
    asked = { ...asked, key: props.drawing.key };
    if (isAnswered) drawn.value = asked;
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
  () => props.isMoving.value,
  (isMoving) => bridge.post(previewHoldMessage(isMoving)),
);
watch(
  [
    drawn,
    () => props.drawing.key,
    () => props.drawing.wantsCapture,
    () => props.isMoving.value,
    () => props.isActive,
  ],
  askCapture,
);
/** The page the iframe shows now: drawn, in the scheme the dashboard is in. */
const shownPage = computed(() =>
  isDrawn.value && !props.drawing.isBackground ? props.page.id : undefined,
);
watch(shownPage, (page, left) => {
  if (left !== undefined) emit("report", left, { isShown: false });
  if (page !== undefined) emit("report", page, { isShown: true });
});
onBeforeUnmount(() => {
  if (shownPage.value !== undefined) {
    emit("report", shownPage.value, { isShown: false });
  }
  renders += 1;
});
watch(
  [bridge.height, isDrawn, () => props.isActive],
  ([height, isShown, isActive]) => {
    if (isShown && isActive && height !== undefined) {
      emit("report", props.page.id, { height });
    }
  },
);
</script>

<template>
  <iframe
    ref="frame"
    class="bg-default pointer-events-none block rounded-md border-0 will-change-transform"
    :class="{ invisible: !isDrawn || drawing.isBackground }"
    :src="src"
    :style="{ width: `${OVERVIEW_FRAME_WIDTH}px`, height: `${height}px` }"
    :title="t('dms.mockup.thumbnail_title', { name: page.title })"
    tabindex="-1"
    aria-hidden="true"
    :data-drawn="isDrawn ? page.id : undefined"
    :data-background="drawing.isBackground ? '' : undefined"
    data-dms-mockup-overview-preview
  />
</template>
