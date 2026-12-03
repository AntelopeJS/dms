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
  PreviewVariables,
} from "../../utils/blockPreviewMessages";
import type { PreviewTheme } from "../../utils/blockPreview";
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
  type CapturedLayout,
  type PageCaptures,
} from "../../utils/mockupCaptures";
import {
  assignSlots,
  layoutSections,
  pageAt,
  wantedLivePages,
  type OverviewCamera,
  type OverviewFrame,
  type OverviewSectionLabel,
} from "../../utils/mockupOverview";
import {
  type OverviewSectionTitle,
  overviewSections,
} from "../../utils/mockupOverviewSections";
import type { PagePoint, PinCanvas } from "../../utils/mockupPins";
import { pageForest } from "../../utils/mockupPageTree";
import {
  useCanvasCamera,
  type CanvasCamera,
  type CanvasViewport,
} from "./useCanvasCamera";
import type { ClientPoint } from "./useMockupPins";
import {
  useOverviewCaptures,
  type OverviewCaptures,
} from "./useOverviewCaptures";

/** How many pages the overview draws live at once, each in an iframe of its own: the pages in view at the zoom where a frame is still worth drawing live, and the picked one. The others are shown as images. */
const LIVE_FRAMES = 5;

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
  /** The installed modules, a row of frames each for the pages it adds or extends. */
  modules: ComputedRef<readonly MockupModule[]>;
  /** Whether a past version of the spec is shown, whose pages are drawn but never sent to the server as captures. */
  isReadOnly: Readonly<Ref<boolean>>;
  /** The mockup's live state, which the captures are sent and released by. */
  state: Readonly<ShallowRef<MockupState | undefined>>;
  /** The CSS variables the live frames draw with. */
  variables: Readonly<Ref<PreviewVariables>>;
  /** Light or dark, the canvas's scheme, for a page that names none. */
  scheme: Readonly<Ref<PreviewTheme>>;
}

/** The overview of every page of the mockup: where each frame sits, where the camera looks, and which frames are drawn live. Live frames neither change page nor are captured while its camera is moving. */
export interface MockupOverview extends CanvasCamera {
  frames: ComputedRef<OverviewFrame[]>;
  /** The label above each section's frames; none for a mockup without sections. */
  labels: ComputedRef<OverviewSectionLabel<OverviewSectionTitle>[]>;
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
  /** Whether the page has no capture for `key`, and no failed try for it. */
  needsCapture: (page: string, key: string) => boolean;
  /** Keeps the image the live frame of `page` drew for `key`. */
  capture: (page: string, key: string, image: Blob) => void;
  /** Records that the live frame of `page` could not draw its image for `key`: the page is not drawn again to be captured. */
  captureFailed: (page: string, key: string) => void;
  /** Every page as the pins read it: its blocks, once its live frame reported them, and its frame's size. */
  canvases: ComputedRef<PinCanvas[]>;
  /** The page, and the point of its frame, under a point of the screen. */
  toFrame: (client: ClientPoint) => PagePoint | undefined;
  /** Records what the live frame of `page` reported. */
  report: (page: string, report: OverviewReport) => void;
  /** Records that the iframe of a live slot booted, which lets the next one boot. */
  booted: (slot: number) => void;
}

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
              heights.value.get(page.id) ?? captured.value.get(page.id)?.height,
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
        layouts.value.get(page.id) ?? captured.value.get(page.id)?.blocks ?? [];
      return [
        { page, blocks, width: frame.rect.width, height: frame.rect.height },
      ];
    }),
  );
  function report(page: string, { height, blocks }: OverviewReport): void {
    if (height !== undefined && heights.value.get(page) !== height) {
      heights.value = new Map(heights.value).set(page, height);
    }
    if (blocks && !sameBlockRects(layouts.value.get(page), blocks)) {
      layouts.value = new Map(layouts.value).set(page, blocks);
    }
  }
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

/** What the live slots are handed out by: where each frame sits, which is picked, and which still need an image. */
interface LiveSlotPages {
  frames: ComputedRef<OverviewFrame[]>;
  picked: Readonly<Ref<string | undefined>>;
  captured: OverviewCaptures;
}

/**
 * The pages drawn live while the overview is open: the picked page, the
 * frames in view while a frame is wide enough to be worth it, and the pages
 * with no current image, in that order, each holding a slot, at most
 * {@link LIVE_FRAMES}. The iframes of the overview share the window's main
 * thread, so the pool grows by one iframe at a time, once every iframe it
 * has booted: the page nearest the middle draws first, and the canvas keeps
 * answering while the others boot. Each page draws once, is captured, and
 * keeps that image for as long as it is not drawn live. No page is handed a
 * slot before the server's captures were read, or failed to be, so a page
 * whose capture the server holds boots no iframe. While the camera
 * moves, the slots stay as they are, since an iframe drawing another page or
 * booting holds the main thread for a whole frame or more; they follow the
 * camera once it rests. While the overview is closed, a page is open and the
 * slots stay as they are too, iframes booted and all, so coming back to the
 * overview draws no boot; they follow the camera again once it opens.
 */
function useLiveSlots(
  isOpen: Readonly<Ref<boolean>>,
  { frames, picked, captured }: LiveSlotPages,
  camera: Readonly<Ref<OverviewCamera>>,
  isMoving: Readonly<Ref<boolean>>,
  viewport: CanvasViewport,
) {
  const slots = ref<(string | undefined)[]>([]);
  const booted = shallowRef<ReadonlySet<number>>(new Set());
  watch(
    [
      isOpen,
      frames,
      camera,
      isMoving,
      viewport.size,
      booted,
      picked,
      captured.captures,
      captured.keys,
      captured.failed,
      captured.isSettled,
    ],
    () => {
      if (!isOpen.value) return;
      if (!viewport.hasSize.value || isMoving.value) return;
      if (!captured.isSettled.value) return;
      const wanted = wantedLivePages({
        frames: frames.value,
        camera: camera.value,
        viewport: viewport.size.value,
        picked: picked.value,
        needsCapture: (id) => {
          const key = captured.keys.value.get(id);
          return key !== undefined && captured.needsCapture(id, key);
        },
      });
      const capacity = Math.min(LIVE_FRAMES, booted.value.size + 1);
      const next = assignSlots(slots.value, wanted, capacity);
      if (next.some((id, index) => id !== slots.value[index])) {
        slots.value = next;
      }
    },
  );
  return {
    slots,
    booted: (slot: number) => {
      if (!booted.value.has(slot)) {
        booted.value = new Set(booted.value).add(slot);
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
  const { frames, labels, canvases, report, drawnOf } = usePageReports(options);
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
    if (!isShown) picked.value = undefined;
  });
  const captured = useOverviewCaptures(options, drawnOf);
  const { slots, booted } = useLiveSlots(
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
    needsCapture: captured.needsCapture,
    capture: captured.capture,
    captureFailed: captured.captureFailed,
    canvases,
    booted,
    toFrame: (client) =>
      pageAt(frames.value, camera.value, viewport.toViewport(client)),
    report,
    ...moves,
  };
}
