import {
  computed,
  onBeforeUnmount,
  onScopeDispose,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from "vue";
import { useResizeObserver, useTimeoutFn } from "@vueuse/core";
import { isReducedMotionActive } from "../../../utils/reducedMotion";
import type { PreviewBlockRect } from "../../utils/blockPreviewMessages";
import { sameBlockRects } from "../../utils/blockPreviewRects";
import type {
  MockupCategory,
  MockupDataMode,
  MockupModule,
  MockupPageState,
  MockupState,
} from "../../utils/mockup";
import {
  mockupCaptures,
  shownCapture,
  type CapturedLayout,
  type PageCaptures,
} from "../../utils/mockupCaptures";
import {
  zoomAt,
  zoomFloor,
  ZOOM_STEP,
  type CanvasView,
  type ViewportPoint,
  type ViewportSize,
} from "../../../components/flow-canvas/canvasCamera";
import {
  fitCamera,
  framesBounds,
  layoutSections,
  pageAt,
  revealCamera,
  type OverviewFrame,
  type OverviewSectionLabel,
} from "../../utils/mockupOverview";
import type { MockupSidebarExtras } from "../../utils/mockupFrame";
import {
  type OverviewSectionTitle,
  overviewSections,
} from "../../utils/mockupOverviewSections";
import type { PagePoint, PinCanvas } from "../../utils/mockupPins";
import { pageForest } from "../../utils/mockupPageTree";
import { pageDrawing, type PageDrawing } from "../../utils/mockupPageDrawing";
import { currentSketchScheme } from "../../utils/sketch";
import type { ClientPoint } from "./useMockupPins";
import { useLiveSlots } from "./useLiveSlots";
import { useOverviewCaptures } from "./useOverviewCaptures";

/** The room kept between the viewport's edges and the frames a fit or a reveal shows, titles included. */
const FIT_PADDING_PX = 56;

/** The room a fit keeps once the frames sit under section titles, which stand above their pages' titles. */
const SECTIONED_FIT_PADDING_PX = 96;

/** How long the camera eases to where a control sent it. */
const EASE_MS = 220;

/** How long the camera stays still before the live frames follow it: longer than an ease, shorter than a pause to look. */
const REST_MS = 250;

/** How long a live frame's height must hold still before it replaces the captured one it takes over from, which is final while the frame still lays out. */
const HEIGHT_SETTLE_MS = 300;

/** What a live frame's preview last said about its page. */
export interface OverviewReport {
  /** The height of the page's document. */
  height?: number;
  /** Where each block of the page sits. */
  blocks?: PreviewBlockRect[];
}

interface OverviewOptions {
  /** The mockup's name, which keeps its camera apart from another mockup's. */
  name: string;
  /** Whether the Overview is on screen: the mockup's home, while no page is open. */
  isOpen: Readonly<Ref<boolean>>;
  /** The pages to lay out, in the sidebar's order: a previewed version's while one is. A table's generated form pages, which no spec page holds, are left out. */
  pages: ComputedRef<readonly MockupPageState[]>;
  /** The sidebar's sections, a row of frames each. */
  categories: ComputedRef<readonly MockupCategory[]>;
  /** The developer's Real data choice, if any: each page draws, and is captured, by it. */
  dataMode: Readonly<Ref<MockupDataMode | undefined>>;
  /** What the sidebar of each page draws besides its menu, by page id: a page is captured again when its own changes. */
  sidebars: Readonly<Ref<ReadonlyMap<string, MockupSidebarExtras>>>;
  /** The installed modules, a row of frames each for the pages it adds or extends. */
  modules: ComputedRef<readonly MockupModule[]>;
  /** Whether a past version of the spec is shown, whose pages are drawn but never sent to the server as captures. */
  isReadOnly: Readonly<Ref<boolean>>;
  /** The mockup's live state, which the captures are sent and released by. */
  state: Readonly<ShallowRef<MockupState | undefined>>;
}

/** The overview of every page of the mockup: where each frame sits, where the camera looks, and which frames are drawn live. */
export interface MockupOverview {
  frames: ComputedRef<OverviewFrame[]>;
  /** The label above each section's frames; none for a mockup without sections. */
  labels: ComputedRef<OverviewSectionLabel<OverviewSectionTitle>[]>;
  camera: Readonly<Ref<CanvasView>>;
  /**
   * The page each live slot draws. A slot is one iframe, kept across the
   * pages it draws; a page without a slot shows its capture, or a placeholder
   * while it has none.
   */
  slots: Readonly<Ref<(string | undefined)[]>>;
  /** The page picked with a click, which stays drawn live until the Overview closes. */
  picked: Readonly<Ref<string | undefined>>;
  /** Picks `page`, or nothing. */
  pick: (page: string | undefined) => void;
  /** Whether the camera is moving: from a move until it has been still for a while. Live frames neither change page nor are captured meanwhile. */
  isMoving: Readonly<Ref<boolean>>;
  /** Whether the overview is on screen: while it is not, it holds its slots and does no work. */
  isOpen: Readonly<Ref<boolean>>;
  /** Whether the mockup has pages, every page has an image current for it or gave up on one, and the server's captures were read: nothing is left to draw live. */
  isSettled: ComputedRef<boolean>;
  /** The key each page's capture is current for, by page id. */
  captureKeys: ComputedRef<ReadonlyMap<string, string>>;
  /** The image each page's live frame drew, by page id, current or out of date. */
  captures: Readonly<Ref<PageCaptures>>;
  /** What the live frame of `page` is to draw: the scheme, the key its capture is current for, and whether it is wanted; a background drawing is of the scheme the dashboard is not in, which the frame never shows. */
  drawingOf: (page: string) => PageDrawing;
  /** Whether the page has no capture for `key`, and no failed try for it. */
  needsCapture: (page: string, key: string) => boolean;
  /** Keeps the image the live frame of `page` drew for `key`. */
  capture: (page: string, key: string, image: Blob) => void;
  /** Records that the live frame of `page` could not draw its image for `key`: the page is not drawn again to be captured. */
  captureFailed: (page: string, key: string) => void;
  /** Every page as the pins read it: its blocks, once its live frame reported them, and its frame's size. */
  canvases: ComputedRef<PinCanvas[]>;
  /** Hands the overview the element its frames are drawn in, or null once it is gone. */
  attach: (element: Element | null) => void;
  /** The size of that element, 0 by 0 until it is measured. */
  viewport: Readonly<Ref<ViewportSize>>;
  /** The page, and the point of its frame, under a point of the screen. */
  toFrame: (client: ClientPoint) => PagePoint | undefined;
  /** Records what the live frame of `page` reported. */
  report: (page: string, report: OverviewReport) => void;
  /** Records that the iframe of a live slot booted, which lets the next one boot. */
  booted: (slot: number) => void;
  panBy: (dx: number, dy: number) => void;
  /** Zooms by `factor` around a point of the screen, or the middle of the viewport. */
  zoomBy: (factor: number, client?: ClientPoint) => void;
  /** One step in or out, around the middle of the viewport. */
  step: (direction: 1 | -1) => void;
  /** Zooms to 100%, around the middle of the viewport. */
  reset: () => void;
  /** Shows every page, and keeps showing them all as their heights come in, until the camera is moved. */
  fitAll: () => void;
  /** Pans the least that shows the frame of `page`. */
  reveal: (page: string) => void;
}

/** The camera between `from` and `to`, `progress` of the way. */
function between(
  from: CanvasView,
  to: CanvasView,
  progress: number,
): CanvasView {
  const at = (start: number, end: number) => start + (end - start) * progress;
  return {
    x: at(from.x, to.x),
    y: at(from.y, to.y),
    zoom: at(from.zoom, to.zoom),
  };
}

/** The camera, and its easing to where a control sends it, which reduced motion skips. */
function useCamera(camera: Ref<CanvasView>) {
  let easing: number | undefined;

  function stop(): void {
    if (easing !== undefined) cancelAnimationFrame(easing);
    easing = undefined;
  }

  function jump(next: CanvasView): void {
    stop();
    camera.value = next;
  }

  function ease(next: CanvasView): void {
    if (isReducedMotionActive()) {
      jump(next);
      return;
    }
    stop();
    const from = camera.value;
    const start = performance.now();
    const frame = (now: number) => {
      const progress = Math.min(1, (now - start) / EASE_MS);
      camera.value = between(from, next, 1 - (1 - progress) ** 3);
      easing = progress < 1 ? requestAnimationFrame(frame) : undefined;
    };
    easing = requestAnimationFrame(frame);
  }

  onBeforeUnmount(stop);

  return { camera, jump, ease };
}

/** The element the frames are drawn in, its size, and where a point of the screen falls on it. */
function useViewport() {
  const element = shallowRef<HTMLElement>();
  const size = ref<ViewportSize>({ width: 0, height: 0 });
  useResizeObserver(element, ([entry]) => {
    size.value = {
      width: entry?.contentRect.width ?? 0,
      height: entry?.contentRect.height ?? 0,
    };
  });
  return {
    size,
    hasSize: computed(() => size.value.width > 0 && size.value.height > 0),
    attach: (next: Element | null) => {
      element.value =
        next !== null && next instanceof HTMLElement ? next : undefined;
    },
    middle: (): ViewportPoint => ({
      x: size.value.width / 2,
      y: size.value.height / 2,
    }),
    toViewport: (client: ClientPoint): ViewportPoint => {
      const box = element.value?.getBoundingClientRect();
      return { x: client.x - (box?.left ?? 0), y: client.y - (box?.top ?? 0) };
    },
  };
}

type Viewport = ReturnType<typeof useViewport>;

/**
 * Where each frame sits, from the heights the live frames reported, and each
 * page as the pins read it, from the block layouts they reported. Both are
 * kept per page, so they outlive the iframe that reported them.
 */
function usePageReports(options: OverviewOptions) {
  const captured = mockupCaptures(options.name);
  const pages = computed(() =>
    options.pages.value.filter((page) => !page.generated),
  );
  const heights = shallowRef<ReadonlyMap<string, number>>(new Map());
  const layouts = shallowRef<ReadonlyMap<string, PreviewBlockRect[]>>(
    new Map(),
  );
  const layout = computed(() => {
    const categories = options.categories.value;
    const forest = pageForest(pages.value, {
      idOf: (page) => page.id,
      parentOf: (page) => page.parent,
    });
    const sections = overviewSections(
      categories,
      options.modules.value,
      forest.roots,
    );
    const isSectioned =
      categories.length > 0 ||
      sections.some(
        (section) =>
          section.title.module !== undefined ||
          section.title.isSettings === true,
      );
    return layoutSections<OverviewSectionTitle>(
      sections.map((section) => ({
        ...(isSectioned && { label: section.title }),
        pages: section.pages
          .flatMap((page) => [
            page,
            ...forest.descendants(page.id).map((child) => child.page),
          ])
          .map((page) => ({
            id: page.id,
            height:
              heights.value.get(page.id) ??
              shownCapture(captured.value, page.id, currentSketchScheme())
                ?.height,
          })),
      })),
    );
  });
  const frames = computed(() => layout.value.frames);
  const labels = computed(() => layout.value.labels);
  const canvases = computed((): PinCanvas[] =>
    pages.value.flatMap((page) => {
      const frame = frames.value.find((entry) => entry.id === page.id);
      if (!frame) return [];
      const blocks =
        layouts.value.get(page.id) ??
        shownCapture(captured.value, page.id, currentSketchScheme())?.blocks ??
        [];
      return [
        { page, blocks, width: frame.rect.width, height: frame.rect.height },
      ];
    }),
  );
  const settling = new Map<string, ReturnType<typeof setTimeout>>();
  function setHeight(page: string, height: number): void {
    if (heights.value.get(page) !== height) {
      heights.value = new Map(heights.value).set(page, height);
    }
  }
  function report(page: string, { height, blocks }: OverviewReport): void {
    if (height !== undefined) {
      const isHeld =
        !heights.value.has(page) &&
        shownCapture(captured.value, page, currentSketchScheme())?.height !==
          undefined;
      if (!isHeld) setHeight(page, height);
      else {
        clearTimeout(settling.get(page));
        settling.set(
          page,
          setTimeout(() => {
            settling.delete(page);
            setHeight(page, height);
          }, HEIGHT_SETTLE_MS),
        );
      }
    }
    if (blocks && !sameBlockRects(layouts.value.get(page), blocks)) {
      layouts.value = new Map(layouts.value).set(page, blocks);
    }
  }
  onScopeDispose(() => settling.forEach((timer) => clearTimeout(timer)));
  return {
    frames,
    labels,
    canvases,
    report,
    drawnOf: (page: string): CapturedLayout => ({
      height: heights.value.get(page),
      blocks: layouts.value.get(page),
    }),
  };
}

/**
 * The camera and what moves it. It starts with every page fitted, and fitting
 * them again keeps them fitted, the camera following their bounds as heights
 * come in, until anything else moves it; the controls and the keyboard ease
 * it, the pointer moves it at once. It stays where it is while the Overview
 * is closed, so a page left goes back to the Overview as it was, and it is
 * kept by mockup, outside the viewer, which the dashboard builds again on a
 * step of the browser's history. The camera is moving from a move until it
 * has been still for {@link REST_MS}.
 */
function useCameraControls(
  name: string,
  isOpen: Readonly<Ref<boolean>>,
  frames: ComputedRef<OverviewFrame[]>,
  viewport: Viewport,
  fitPadding: ComputedRef<number>,
) {
  const { camera, jump, ease } = useCamera(
    useDmsState<CanvasView>(`dms.mockup.overview.camera:${name}`, () => ({
      x: 0,
      y: 0,
      zoom: 1,
    })),
  );
  const isFitted = useDmsState<boolean>(
    `dms.mockup.overview.fitted:${name}`,
    () => true,
  );
  const isMoving = ref(false);
  const rest = useTimeoutFn(
    () => {
      isMoving.value = false;
    },
    REST_MS,
    { immediate: false },
  );

  function fitted(): CanvasView | undefined {
    const bounds = framesBounds(frames.value);
    if (!bounds || !viewport.hasSize.value) return undefined;
    return fitCamera(bounds, viewport.size.value, fitPadding.value);
  }

  watch([isOpen, viewport.hasSize, () => framesBounds(frames.value)], () => {
    const next = isFitted.value && isOpen.value ? fitted() : undefined;
    if (next) jump(next);
  });

  function moved(next: CanvasView, isEased = false): void {
    isFitted.value = false;
    isMoving.value = true;
    rest.start();
    if (isEased) ease(next);
    else jump(next);
  }

  return {
    camera,
    isMoving,
    panBy: (dx: number, dy: number) =>
      moved({
        ...camera.value,
        x: camera.value.x + dx,
        y: camera.value.y + dy,
      }),
    zoomBy: (factor: number, client?: ClientPoint) => {
      const at = client ? viewport.toViewport(client) : viewport.middle();
      moved(
        zoomAt(
          camera.value,
          camera.value.zoom * factor,
          at,
          zoomFloor(fitted()),
        ),
      );
    },
    step: (direction: 1 | -1) => {
      const zoom = camera.value.zoom * ZOOM_STEP ** direction;
      moved(
        zoomAt(camera.value, zoom, viewport.middle(), zoomFloor(fitted())),
        true,
      );
    },
    reset: () => {
      const at = viewport.middle();
      moved(zoomAt(camera.value, 1, at, zoomFloor(fitted())), true);
    },
    fitAll: () => {
      const next = fitted();
      if (!next) return;
      ease(next);
      isFitted.value = true;
    },
    reveal: (page: string) => {
      const frame = frames.value.find((entry) => entry.id === page);
      if (!frame || !viewport.hasSize.value) return;
      const next = revealCamera(
        camera.value,
        frame.rect,
        viewport.size.value,
        FIT_PADDING_PX,
      );
      if (next.x !== camera.value.x || next.y !== camera.value.y) {
        moved(next, true);
      }
    },
  };
}

/**
 * The overview of a mockup: every page side by side as a frame at its real
 * size, on a canvas the camera pans and zooms. A few frames are drawn live,
 * each in one of a few iframes reused across pages. Every page is drawn live
 * once and captured as an image, which its frame keeps showing whenever the
 * page is not live; the heights and block layouts the live frames report
 * outlive them too, so a frame keeps its size, and its pins their blocks,
 * once its iframe draws another page.
 */
export function useMockupOverview(options: OverviewOptions): MockupOverview {
  const { isOpen } = options;
  const viewport = useViewport();
  const { frames, labels, canvases, report, drawnOf } = usePageReports(options);
  const fitPadding = computed(() =>
    labels.value.length ? SECTIONED_FIT_PADDING_PX : FIT_PADDING_PX,
  );
  const { camera, isMoving, ...moves } = useCameraControls(
    options.name,
    isOpen,
    frames,
    viewport,
    fitPadding,
  );
  const picked = ref<string>();
  watch(isOpen, (isShown) => {
    if (!isShown) picked.value = undefined;
  });
  const captured = useOverviewCaptures(options, drawnOf);
  const { slots, background, booted } = useLiveSlots(
    isOpen,
    { frames, picked, captured },
    camera,
    isMoving,
    viewport,
  );

  return {
    frames,
    labels,
    camera,
    slots,
    picked,
    pick: (page) => {
      picked.value = page;
    },
    isMoving,
    isOpen,
    isSettled: computed(
      () =>
        captured.isSettled.value &&
        frames.value.length > 0 &&
        frames.value.every(({ id }) => {
          const key = captured.keys.value.get(id);
          return key === undefined || !captured.needsCapture(id, key);
        }),
    ),
    captureKeys: captured.keys,
    captures: captured.captures,
    drawingOf: (page) => {
      const key = captured.keys.value.get(page);
      return pageDrawing({
        scheme: currentSketchScheme(),
        key,
        otherKey: captured.otherKeys.value.get(page),
        isBackground: background.value.has(page),
        needsCapture: key !== undefined && captured.needsCapture(page, key),
      });
    },
    needsCapture: captured.needsCapture,
    capture: captured.capture,
    captureFailed: captured.captureFailed,
    canvases,
    booted,
    attach: viewport.attach,
    viewport: viewport.size,
    toFrame: (client) =>
      pageAt(frames.value, camera.value, viewport.toViewport(client)),
    report,
    ...moves,
  };
}
