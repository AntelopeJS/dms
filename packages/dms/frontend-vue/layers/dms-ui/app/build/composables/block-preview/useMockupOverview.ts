import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from "vue";
import type {
  PreviewBlockRect,
  PreviewRect,
  PreviewVariables,
} from "../../utils/blockPreviewMessages";
import type { PreviewTheme } from "../../utils/blockPreview";
import { sameBlockRects } from "../../utils/blockPreviewRects";
import type {
  MockupCategory,
  MockupModule,
  MockupPageState,
  MockupState,
} from "../../utils/mockup";
import {
  mockupCaptures,
  shownCapture,
  type CapturedLayout,
  type DrawnDesign,
  type PageCaptures,
} from "../../utils/mockupCaptures";
import { statePagesOf } from "../../utils/mockupPageStates";
import type { ViewportSize } from "../../../components/flow-canvas/canvasCamera";
import {
  layoutIsolation,
  OVERVIEW_MIN_HEIGHT,
  pageAt,
  type OverviewFrame,
  type OverviewLayout,
  type OverviewSectionLabel,
} from "../../utils/mockupOverview";
import type { MockupSidebarExtras } from "../../utils/mockupFrame";
import {
  layoutOverview,
  type OverviewSectionTitle,
} from "../../utils/mockupOverviewSections";
import { pageExits } from "../../utils/mockupPageExits";
import type { PagePoint, PinCanvas } from "../../utils/mockupPins";
import {
  isolatedPages,
  overviewArrows,
  type OverviewArrow,
} from "../../utils/mockupOverviewArrows";
import { useCanvasCamera, type CanvasCamera } from "./useCanvasCamera";
import { pageDrawing, type PageDrawing } from "../../utils/mockupPageDrawing";
import type { ClientPoint } from "./useMockupPins";
import { useLiveSlots } from "./useLiveSlots";
import {
  useOverviewCaptures,
  type OverviewCaptures,
} from "./useOverviewCaptures";

/** The room kept between the viewport's edges and the frames a fit or a reveal shows, titles included. */
const FIT_PADDING_PX = 56;

/** The room a fit keeps once the frames sit under section titles, which stand above their pages' titles. */
const SECTIONED_FIT_PADDING_PX = 96;

/** What a live frame's preview last said about its page. */
export interface OverviewReport {
  /** The height of the page's document. */
  height?: number;
  /** Where each block of the page sits. */
  blocks?: PreviewBlockRect[];
  /** The box of the page's own content. */
  content?: PreviewRect;
  /** Whether the live frame shows the page now: while it does, the frame is as tall as the live page, and once it no longer does, as tall as the image it shows. */
  isShown?: boolean;
}

interface OverviewOptions {
  /** The mockup's name, which keeps its camera apart from another mockup's. */
  name: string;
  /** Whether the Overview is on screen: the mockup's home, while no page is open and the Pages mode shows. */
  isOpen: Readonly<Ref<boolean>>;
  /** Whether another view covers the canvas, the DB explorer: while it does, no page is drawn live. */
  isCovered: Readonly<Ref<boolean>>;
  /** The pages to lay out, in the sidebar's order: a previewed version's while one is. A table's generated form pages, which no spec page holds, are left out. */
  pages: ComputedRef<readonly MockupPageState[]>;
  /** The sidebar's sections, which the frames are laid out by. */
  categories: ComputedRef<readonly MockupCategory[]>;
  /** The space whose pages are laid out, none for every page: the pages of the others are still captured. */
  space: Readonly<Ref<string | undefined>>;
  /** What the sidebar of each page draws besides its menu, by page id: a page is captured again when its own changes. */
  sidebars: Readonly<Ref<ReadonlyMap<string, MockupSidebarExtras>>>;
  /** The installed modules, each a section for the pages it adds or extends. */
  modules: ComputedRef<readonly MockupModule[]>;
  /** Whether a past version of the spec is shown, whose pages are drawn but never sent to the server as captures. */
  isReadOnly: Readonly<Ref<boolean>>;
  /** The mockup's live state, which the captures are sent and released by. */
  state: Readonly<ShallowRef<MockupState | undefined>>;
  /** The CSS variables the live frames draw with. */
  variables: Readonly<Ref<PreviewVariables>>;
  /** What the frames draw of the written design: the fingerprint a capture is current for, and the variables drawn over the stylesheet; undefined until the design is read, while no capture is current or asked for. */
  design: Readonly<Ref<DrawnDesign | undefined>>;
  /** Light or dark, the canvas's scheme, for a page that names none. */
  scheme: Readonly<Ref<PreviewTheme>>;
}

/** The overview of every page of the mockup: where each frame sits, where the camera looks, and which frames are drawn live. Live frames neither change page nor are captured while its camera is moving. */
export interface MockupOverview extends CanvasCamera {
  /** The frames on the canvas: every page's of the space shown, where the layout puts it, or while a page is isolated, its own and those of the pages its arrows reach, laid out again around it. */
  frames: ComputedRef<OverviewFrame[]>;
  /** The label above each section's frames on the canvas; none for a mockup without sections, nor while a page is isolated, whose frames the sections no longer group. */
  labels: ComputedRef<OverviewSectionLabel<OverviewSectionTitle>[]>;
  /** The arrows between the frames on the canvas. */
  arrows: ComputedRef<OverviewArrow[]>;
  /** The page isolated with the pages its arrows reach, while one is: it is dropped when the Overview closes. */
  isolated: ComputedRef<string | undefined>;
  /** Isolates `page` with the pages its arrows reach, laid out again around it, or with none brings every page back to where the full layout puts it, and fits the camera on what shows. */
  isolate: (page: string | undefined) => void;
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
  /** Whether the overview is on screen: while it is not, it holds its slots and does no work. */
  isOpen: Readonly<Ref<boolean>>;
  /** Whether the mockup has pages, every page has an image current for it or gave up on one, and the server's captures were read: nothing is left to draw live. */
  isSettled: ComputedRef<boolean>;
  /** The key each page's capture is current for, by page id. */
  captureKeys: ComputedRef<ReadonlyMap<string, string>>;
  /** The image each page's live frame drew, by page id, current or out of date. */
  captures: Readonly<Ref<PageCaptures>>;
  /** Whether the server's captures were read, or could not be: until then, a page with no image may have one there. */
  hasReadCaptures: Readonly<Ref<boolean>>;
  /** What the live frame of `page` is to draw: the scheme, the key its capture is current for, and whether it is wanted; a background drawing, which `isBackground` says when the Overview's own slots do not, is of the scheme the dashboard is not in, which the frame never shows. */
  drawingOf: (page: string, isBackground?: boolean) => PageDrawing;
  /** Whether the page has no capture for `key`, and no failed try for it. */
  needsCapture: (page: string, key: string) => boolean;
  /** Keeps the image the live frame of `page` drew for `key`, and shows it once the camera rests. */
  capture: (page: string, key: string, image: Blob) => void;
  /** Records that the live frame of `page` could not draw its image for `key`: the page is not drawn again to be captured. */
  captureFailed: (page: string, key: string) => void;
  /** Every page as the pins read it: its blocks, once its live frame reported them, and its frame's size. */
  canvases: ComputedRef<PinCanvas[]>;
  /** Where the blocks of the picture kept under `id` sit: as its live frame reported them, else as its image has them. */
  blocksOf: (id: string) => readonly PreviewBlockRect[];
  /** How tall the frame of `page` is; undefined before the page was ever drawn. */
  heightOf: (page: string) => number | undefined;
  /** The size of the element the frames are drawn in, 0 by 0 until it is measured. */
  viewport: Readonly<Ref<ViewportSize>>;
  /** The page, and the point of its frame, under a point of the screen. */
  toFrame: (client: ClientPoint) => PagePoint | undefined;
  /** Records what the live frame of `page` reported. */
  report: (page: string, report: OverviewReport) => void;
  /** Records that the iframe of a live slot booted, which lets the next one boot. */
  booted: (slot: number) => void;
}

/**
 * What the live frames reported of their pages: the height, the block layout
 * and the content box of each, kept per page so they outlive the iframe that reported them,
 * and the pages a live frame shows now.
 */
function usePageReports() {
  const heights = shallowRef<ReadonlyMap<string, number>>(new Map());
  const layouts = shallowRef<ReadonlyMap<string, PreviewBlockRect[]>>(
    new Map(),
  );
  const contents = new Map<string, PreviewRect>();
  const shown = shallowRef<ReadonlySet<string>>(new Set());
  function report(
    page: string,
    { height, blocks, content, isShown }: OverviewReport,
  ): void {
    if (content) contents.set(page, content);
    if (height !== undefined && heights.value.get(page) !== height) {
      heights.value = new Map(heights.value).set(page, height);
    }
    if (blocks && !sameBlockRects(layouts.value.get(page), blocks)) {
      layouts.value = new Map(layouts.value).set(page, blocks);
    }
    if (isShown !== undefined && shown.value.has(page) !== isShown) {
      const next = new Set(shown.value);
      if (isShown) next.add(page);
      else next.delete(page);
      shown.value = next;
    }
  }
  return {
    heights,
    layouts,
    shown,
    report,
    drawnOf: (page: string): CapturedLayout => ({
      height: heights.value.get(page),
      blocks: layouts.value.get(page),
      content: contents.get(page),
    }),
  };
}

/** Whether two layouts put the same frames and section titles at the same places, so a picture that lands at its frame's size lays nothing out again. */
function sameLayout(
  left: OverviewLayout<OverviewSectionTitle>,
  right: OverviewLayout<OverviewSectionTitle>,
): boolean {
  return (
    left.frames.length === right.frames.length &&
    left.frames.every(({ id, rect }, index) => {
      const other = right.frames[index];
      return (
        other?.id === id &&
        other.rect.x === rect.x &&
        other.rect.y === rect.y &&
        other.rect.width === rect.width &&
        other.rect.height === rect.height
      );
    }) &&
    left.labels.length === right.labels.length &&
    left.labels.every(({ label, x, y, width, pages }, index) => {
      const other = right.labels[index];
      return (
        other?.x === x &&
        other.y === y &&
        other.width === width &&
        other.label.category === label.category &&
        other.label.module === label.module &&
        other.label.isSettings === label.isSettings &&
        other.pages.join("\0") === pages.join("\0")
      );
    })
  );
}

/**
 * Where each frame sits, each as tall as the picture it shows: the live page
 * while a live frame shows it, else the image of the page the frame shows,
 * drawn from `keys` when there is one, else the height the live frame last
 * reported; the arrows between them, named by the buttons that make them; and
 * each page as the pins read it, from the block layouts the live frames
 * reported, else its image's.
 */
function usePageLayout(
  options: OverviewOptions,
  reports: ReturnType<typeof usePageReports>,
  keys: Readonly<Ref<ReadonlyMap<string, string>>>,
) {
  const { processI18n } = useTranslation();
  const captured = mockupCaptures(options.name);
  const { heights, layouts, shown } = reports;
  const all = computed(() =>
    options.pages.value.filter((page) => !page.generated),
  );
  const pages = computed(() => {
    const space = options.space.value;
    return space === undefined
      ? all.value
      : all.value.filter((page) => page.space === space);
  });
  const heightOf = (page: string) =>
    (shown.value.has(page) ? heights.value.get(page) : undefined) ??
    shownCapture(
      captured.value,
      page,
      options.scheme.value,
      keys.value.get(page),
    )?.height ??
    heights.value.get(page);
  const exits = computed(
    () => new Map(pages.value.map((page) => [page.id, pageExits(page)])),
  );
  const layoutOf = (
    laid: readonly MockupPageState[],
    previous: OverviewLayout<OverviewSectionTitle> | undefined,
  ) => {
    const next = layoutOverview({
      pages: laid,
      categories: options.categories.value,
      modules: options.modules.value,
      heightOf,
    });
    return previous && sameLayout(previous, next) ? previous : next;
  };
  const full = computed<OverviewLayout<OverviewSectionTitle>>((previous) =>
    layoutOf(all.value, previous),
  );
  const layout = computed<OverviewLayout<OverviewSectionTitle>>((previous) =>
    options.space.value === undefined
      ? full.value
      : layoutOf(pages.value, previous),
  );
  const frames = computed(() => layout.value.frames);
  const labels = computed(() => layout.value.labels);
  const blocksOf = (id: string) =>
    layouts.value.get(id) ??
    shownCapture(captured.value, id, options.scheme.value)?.blocks ??
    [];
  const canvases = computed((): PinCanvas[] =>
    all.value.flatMap((page) => {
      const frame = full.value.frames.find((entry) => entry.id === page.id);
      if (!frame) return [];
      return [
        {
          page,
          blocks: blocksOf(page.id),
          width: frame.rect.width,
          height: frame.rect.height,
        },
      ];
    }),
  );
  return {
    frames,
    labels,
    arrowsOf: (shown: readonly OverviewFrame[]) =>
      overviewArrows(shown, pages.value, {
        exits: exits.value,
        localize: processI18n,
      }),
    canvases,
    blocksOf,
    heightOf: (page: string) => {
      const height = heightOf(page);
      return height && Math.max(height, OVERVIEW_MIN_HEIGHT);
    },
  };
}

/**
 * Keeps each image `capture` is handed, but holds one taken while the camera
 * moves until it rests: showing it then has the browser paint and layer
 * every frame of the Overview again in the middle of the move.
 */
function whileResting(
  capture: OverviewCaptures["capture"],
  isMoving: Readonly<Ref<boolean>>,
): OverviewCaptures["capture"] {
  const landing: Parameters<OverviewCaptures["capture"]>[] = [];
  watch(
    isMoving,
    (moves) => {
      if (!moves) for (const taken of landing.splice(0)) capture(...taken);
    },
    { flush: "sync" },
  );
  return (...taken) => {
    if (isMoving.value) landing.push(taken);
    else capture(...taken);
  };
}

/**
 * The overview of a mockup: every page side by side as a frame at its real
 * size, on a canvas the camera pans and zooms. A few frames are drawn live,
 * each in one of a few iframes reused across pages. Every page is drawn live
 * once and captured as an image, which its frame keeps showing whenever the
 * page is not live. A frame is as tall as the picture it shows: the live page
 * while its live frame shows it, else its image; the heights and block
 * layouts the live frames report outlive them, so a page with no image keeps
 * its size, and its pins their blocks, once its iframe draws another page.
 * Isolating a page hides every page its
 * arrows do not reach, and lays out again the frames left around it.
 */
export function useMockupOverview(options: OverviewOptions): MockupOverview {
  const { isOpen } = options;
  const reports = usePageReports();
  const captured = useOverviewCaptures(
    {
      ...options,
      pages: computed(() => [
        ...options.pages.value,
        ...statePagesOf(options.pages.value),
      ]),
    },
    reports.drawnOf,
  );
  const laidOut = usePageLayout(options, reports, captured.keys);
  const { canvases, blocksOf } = laidOut;
  const allArrows = computed(() => laidOut.arrowsOf(laidOut.frames.value));
  const isolatedPage = ref<string>();
  const kept = computed(() => {
    const page = isolatedPage.value;
    return page !== undefined &&
      laidOut.frames.value.some((frame) => frame.id === page)
      ? isolatedPages(allArrows.value, page)
      : undefined;
  });
  const frames = computed(() => {
    const page = isolatedPage.value;
    return kept.value && page !== undefined
      ? layoutIsolation(page, laidOut.frames.value, allArrows.value)
      : laidOut.frames.value;
  });
  const labels = computed(() => (kept.value ? [] : laidOut.labels.value));
  const arrows = computed(() =>
    kept.value ? laidOut.arrowsOf(frames.value) : allArrows.value,
  );
  const fitPadding = computed(() =>
    labels.value.length ? SECTIONED_FIT_PADDING_PX : FIT_PADDING_PX,
  );
  const { camera, isMoving, viewport, ...moves } = useCanvasCamera({
    mockup: options.name,
    canvas: "overview",
    isOpen,
    frames,
    fitPadding,
    revealPadding: FIT_PADDING_PX,
  });
  const picked = ref<string>();
  watch(isOpen, (isShown) => {
    if (isShown) return;
    picked.value = undefined;
    isolatedPage.value = undefined;
  });
  watch(options.space, () => {
    picked.value = undefined;
    isolatedPage.value = undefined;
    moves.fitAll();
  });
  const { slots, background, booted } = useLiveSlots(
    { isOpen, isCovered: options.isCovered },
    { frames, picked, captured },
    camera,
    isMoving,
    viewport,
  );

  return {
    frames,
    labels,
    arrows,
    camera,
    slots,
    picked,
    pick: (page) => {
      picked.value = page;
    },
    isolated: computed(() =>
      kept.value === undefined ? undefined : isolatedPage.value,
    ),
    isolate: (page) => {
      isolatedPage.value = page;
      moves.fitAll();
    },
    isMoving,
    isOpen,
    isSettled: computed(
      () =>
        captured.isSettled.value &&
        laidOut.frames.value.length > 0 &&
        laidOut.frames.value.every(({ id }) => {
          const key = captured.keys.value.get(id);
          return key === undefined || !captured.needsCapture(id, key);
        }),
    ),
    captureKeys: captured.keys,
    captures: captured.captures,
    hasReadCaptures: captured.isSettled,
    drawingOf: (page, isBackground = background.value.has(page)) => {
      const key = captured.keys.value.get(page);
      return pageDrawing({
        scheme: options.scheme.value,
        key,
        design: options.design.value?.fingerprint ?? "",
        otherKey: captured.otherKeys.value.get(page),
        isBackground,
        needsCapture: key !== undefined && captured.needsCapture(page, key),
        fixed: options.design.value?.fixedScheme,
      });
    },
    needsCapture: captured.needsCapture,
    capture: whileResting(captured.capture, isMoving),
    captureFailed: captured.captureFailed,
    canvases,
    blocksOf,
    heightOf: laidOut.heightOf,
    booted,
    viewport: viewport.size,
    toFrame: (client) =>
      pageAt(frames.value, camera.value, viewport.toViewport(client)),
    report: reports.report,
    ...moves,
  };
}
