import {
  computed,
  onScopeDispose,
  ref,
  shallowRef,
  type ShallowRef,
} from "vue";
import { useTimeoutFn } from "@vueuse/core";
import { useDesignSystem } from "../composables/block-preview/useDesignSystem";
import type { OverviewReport } from "../composables/block-preview/useMockupOverview";
import { useMockupSidebars } from "../composables/block-preview/useMockupSidebars";
import { useMockupTenancy } from "../composables/block-preview/useMockupTenancy";
import {
  MOCKUP_CAPTURE_SUFFIX,
  mockupEndpoint,
  parseMockupState,
  type MockupState,
} from "../utils/mockup";
import { captureKey } from "../utils/mockupCaptures";
import { drawnPagesOf } from "../utils/mockupDrawnPages";
import { OVERVIEW_MIN_HEIGHT } from "../utils/mockupOverview";
import { pageDrawing } from "../utils/mockupPageDrawing";
import type { SketchScheme } from "../utils/sketch";
import type { CardRedrawOutcome } from "./useMockupCardRedraws";

/** How long one redraw has, the frame's boot included, before it counts as failed: the frame's own limit on a draw starts only once its preview booted. */
const REDRAW_TIMEOUT_MS = 60_000;

/** What the redraw of one card's image is given. */
export interface CardCaptureOptions {
  /** The mockup whose first page is drawn. */
  name: string;
  /** The color scheme it is drawn in. */
  scheme: SketchScheme;
  /** The dashboard's language, which the image is drawn in and stored under. */
  locale: string;
  /** Called once when the redraw ends. */
  onSettled: (outcome: CardRedrawOutcome) => void;
}

/**
 * What the hidden frame is handed to draw the first page of the mockup `name`,
 * once its `state` and its written design are read: the viewer's own props for
 * the page, which it keys as the Overview does, none before.
 */
function useCardFrame(
  { name, scheme, locale }: CardCaptureOptions,
  state: ShallowRef<MockupState | undefined>,
) {
  const { $authFetch } = useAuthFetch();
  const { processI18n } = useTranslation();
  const design = useDesignSystem({
    authFetch: $authFetch,
    logoUrl: () => undefined,
    mockup: name,
    base: import.meta.env.BASE_URL,
  });
  const pages = computed(() =>
    drawnPagesOf(state.value, (text) => processI18n(text)),
  );
  const categories = computed(() => state.value?.categories ?? []);
  const modules = computed(() => state.value?.modules ?? []);
  const { tenant } = useMockupTenancy(
    modules,
    computed(() => state.value?.tenants),
  );
  const { sidebars } = useMockupSidebars(state, tenant, pages);

  const frame = computed(() => {
    const read = state.value;
    const written = design.writtenDesign.value;
    const page = pages.value.find(({ id }) => id === read?.pages[0]?.id);
    if (!read || !written || !page) return undefined;
    const sidebar = sidebars.value.get(page.id) ?? {};
    return {
      page,
      pages: pages.value,
      categories: categories.value,
      modules: modules.value,
      settings: read.settings,
      title: read.title || name,
      mockup: name,
      tenant: tenant.value,
      sidebar,
      drawing: pageDrawing({
        scheme,
        key: captureKey(page, locale, written, scheme, sidebar),
        design: written.fingerprint,
        otherKey: undefined,
        isBackground: false,
        needsCapture: true,
        fixed: written.fixedScheme,
      }),
      variables: written.variables,
    };
  });
  return { design, frame };
}

/**
 * The redraw of one mockup's card image, with the live frame of the Overview:
 * it reads the mockup's state and its written design as the viewer does, hands
 * what the viewer would hand a frame to draw the first page, and uploads the
 * image the frame takes with the drawing and the design fingerprint it was
 * taken from, and the scheme and locale it shows. It ends once, with the image
 * stored, or with none and the old image of that scheme deleted: when the state
 * or the design cannot be read, the mockup has no first page, the frame cannot
 * draw it, the upload is refused, or {@link REDRAW_TIMEOUT_MS} passes. The
 * scope's end cancels it without a word to the server.
 */
export function useMockupCardCapture(options: CardCaptureOptions) {
  const { name, scheme, locale } = options;
  const { $authFetch } = useAuthFetch();
  const endpoint = mockupEndpoint(name, MOCKUP_CAPTURE_SUFFIX);
  const state = shallowRef<MockupState>();
  const height = ref(OVERVIEW_MIN_HEIGHT);
  const isMoving = ref(false);
  const cancel = new AbortController();
  const { design, frame } = useCardFrame(options, state);
  let isEnded = false;
  let isSent = false;

  async function end(outcome: CardRedrawOutcome): Promise<void> {
    if (isEnded) return;
    isEnded = true;
    timeout.stop();
    if (outcome === "failed") {
      await $authFetch(endpoint, { method: "DELETE", query: { scheme } }).catch(
        () => undefined,
      );
    }
    if (!cancel.signal.aborted) options.onSettled(outcome);
  }
  const timeout = useTimeoutFn(
    () => end("failed").catch(() => undefined),
    REDRAW_TIMEOUT_MS,
  );
  onScopeDispose(() => {
    isEnded = true;
    cancel.abort();
  });

  async function read(): Promise<void> {
    try {
      const isDesignRead = design.load();
      const parsed = parseMockupState(
        await $authFetch(mockupEndpoint(name), { signal: cancel.signal }),
      );
      if (
        !(await isDesignRead) ||
        !parsed?.pages.length ||
        !parsed.firstPageDrawing
      ) {
        await end("failed");
        return;
      }
      state.value = parsed;
    } catch {
      await end("failed");
    }
  }
  read().catch(() => undefined);

  async function upload(page: string, image: Blob): Promise<void> {
    const drawing = state.value?.firstPageDrawing;
    const written = design.writtenDesign.value;
    if (!drawing || !written) return end("failed");
    try {
      await $authFetch(endpoint, {
        method: "PUT",
        query: { page, drawing, design: written.fingerprint, scheme, locale },
        body: image,
        signal: cancel.signal,
      });
      await end("drawn");
    } catch {
      await end("failed");
    }
  }

  const isDrawnFor = (page: string, key: string): boolean =>
    frame.value?.page.id === page && frame.value.drawing.key === key;

  return {
    /** What the hidden frame is handed; undefined until the mockup is read. */
    frame,
    /** The frame's height, in the page's own pixels. */
    height,
    /** The frame's camera never moves, so it takes its image as soon as the page is drawn. */
    isMoving,
    /** Sizes the frame to the page it drew, as the Overview does, at least a desktop window's. */
    report: (_page: string, report: OverviewReport): void => {
      if (report.height !== undefined) {
        height.value = Math.max(report.height, OVERVIEW_MIN_HEIGHT);
      }
    },
    /** Uploads the image the frame took, once, when it is of the page and key the frame draws now. */
    capture: (page: string, key: string, image: Blob): void => {
      if (isEnded || isSent || !isDrawnFor(page, key)) return;
      isSent = true;
      upload(page, image).catch(() => undefined);
    },
    /** Ends the redraw when the frame could not draw the page it is handed. */
    captureFailed: (page: string, key: string): void => {
      if (isDrawnFor(page, key)) end("failed").catch(() => undefined);
    },
  };
}
