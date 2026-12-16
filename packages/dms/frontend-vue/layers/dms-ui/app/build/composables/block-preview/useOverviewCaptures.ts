import { computed, watch, type Ref, type ShallowRef } from "vue";
import type { PreviewTheme } from "../../utils/blockPreview";
import type { PreviewVariables } from "../../utils/blockPreviewMessages";
import {
  MOCKUP_CAPTURE_SUFFIX,
  mockupEndpoint,
  type MockupPageState,
  type MockupState,
} from "../../utils/mockup";
import {
  captureOf,
  claimCaptureUpload,
  type DrawnDesign,
  findCapture,
  mockupCaptures,
  otherScheme,
  releaseCaptureUpload,
  storePageCapture,
  type CapturedLayout,
} from "../../utils/mockupCaptures";
import type { MockupSidebarExtras } from "../../utils/mockupFrame";
import { useCaptureFailures } from "./useCaptureFailures";
import { useCaptureKeys } from "./useCaptureKeys";
import { useMockupCaptureRelease } from "./useMockupCaptureRelease";
import { usePersistedCaptures } from "./usePersistedCaptures";

/** What the captures of an Overview are kept by. */
export interface OverviewCaptureOptions {
  /** The mockup's name, which the captures are kept under. */
  name: string;
  /** Whether the Overview is on screen: opening it again asks again for the captures that failed. */
  isOpen: Readonly<Ref<boolean>>;
  /** The pages, whose keys the captures are current for. */
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  /** What the sidebar of each page draws besides its menu, by page id: a page is captured again when its own changes. */
  sidebars: Readonly<Ref<ReadonlyMap<string, MockupSidebarExtras>>>;
  /** Whether a past version of the spec is shown: its pages are captured to be drawn, and nothing is sent to the server for them, which keeps the captures of the current pages. */
  isReadOnly: Readonly<Ref<boolean>>;
  /** The mockup's live state: its `firstPageDrawing` is sent with the first page's capture, and the captures it no longer calls for are released. */
  state: Readonly<ShallowRef<MockupState | undefined>>;
  /** The CSS variables the live frames draw with, which a capture is current for. */
  variables: Readonly<Ref<PreviewVariables>>;
  /** What the frames draw of the written design: the fingerprint a capture is current for, and the variables drawn over the stylesheet; undefined until the design is read, while no capture is current or asked for. */
  design: Readonly<Ref<DrawnDesign | undefined>>;
  /** The canvas's scheme, which a capture is current for. */
  scheme: Readonly<Ref<PreviewTheme>>;
}

/**
 * The images of the pages, which show a page whose frame is not drawn live,
 * one per color scheme of the dashboard, so that switching scheme shows the
 * images of the other at once: while nothing is left to capture in the
 * scheme the dashboard is in, {@link OverviewCaptures.prefetch} lists the
 * pages with no image at all in the other. Kept by mockup, outside the viewer, which the dashboard builds again on a
 * step of the browser's history, so a viewer built again finds them, with
 * the height and blocks each page had when it was captured. A capture is
 * current while its key is the page's own, which leaves out the sidebar's menu, so
 * changing one page recaptures that page alone. A page whose live frame could
 * not draw its image is not asked again for the same key until
 * {@link CAPTURE_RETRY_MS} passed, or the Overview opens again. The server
 * keeps the captures too ({@link usePersistedCaptures}): a viewer built reads
 * them all at once, so a page whose key they hold is not drawn live, and each
 * capture a live frame takes is sent to it. The capture of the first page,
 * once current and drawn from fixtures, is also sent to the server with the
 * drawing it shows, the fingerprint of the design it was drawn with, and the
 * scheme and language it was drawn in, which keeps it beside the spec for the
 * cards of the Mockups page, and refuses it when the spec or the design
 * changed since. The same capture is sent again when the drawing moves
 * without its key. A drawing of real rows is never
 * sent, since a capture is kept on disk and `mockups/` is committed and read
 * by the AI, nor is one drawn with a design the editor has not written yet,
 * nor the drawing of a past version, which would replace the capture of the
 * page it was before. No page is captured before the design is read. A newer capture
 * cancels the send of an older first-page one, a failed send is dropped, and
 * a send outlives the Overview. The captures the live state no longer calls
 * for are released ({@link useMockupCaptureRelease}). A page that names its
 * own theme draws the same in both schemes, so one capture serves both.
 */
export function useOverviewCaptures(
  options: OverviewCaptureOptions,
  drawnOf: (page: string) => CapturedLayout,
) {
  const captures = mockupCaptures(options.name);
  const { $authFetch } = useAuthFetch();
  const persisted = usePersistedCaptures(options.name);
  useMockupCaptureRelease(options.name, options.state);
  let upload: AbortController | undefined;
  const failures = useCaptureFailures(options.isOpen);
  const { scheme, keys, otherKeys, locale } = useCaptureKeys(options);
  const isPreviewOnly = () => {
    const written = options.design.value;
    return (
      !written ||
      JSON.stringify(options.variables.value) !==
        JSON.stringify(written.variables)
    );
  };
  function needsCapture(page: string, key: string): boolean {
    return !findCapture(captures.value, page, key) && !failures.has(page, key);
  }
  const prefetch = computed(() =>
    options.pages.value.flatMap(({ id }) => {
      const key = otherKeys.value.get(id);
      const hasImage = captureOf(captures.value, id, otherScheme(scheme.value));
      return key !== undefined && !hasImage && needsCapture(id, key)
        ? [id]
        : [];
    }),
  );
  const firstCapture = computed(() => {
    const first = options.pages.value[0];
    const drawing = options.state.value?.firstPageDrawing;
    const design = options.design.value?.fingerprint;
    if (!first || !drawing || !design || options.isReadOnly.value) {
      return undefined;
    }
    if (isPreviewOnly()) return undefined;
    const page = first.id;
    const key = keys.value.get(page);
    return key !== undefined && findCapture(captures.value, page, key)
      ? { page, key, drawing, design }
      : undefined;
  });
  function send(first: {
    page: string;
    key: string;
    drawing: string;
    design: string;
  }): void {
    const { page, key, drawing, design } = first;
    const taken = findCapture(captures.value, page, key);
    const claim = JSON.stringify([key, drawing, design]);
    if (!taken || !claimCaptureUpload(options.name, page, claim)) return;
    upload?.abort();
    const current = new AbortController();
    upload = current;
    fetch(taken.url, { signal: current.signal })
      .then((response) => response.blob())
      .then((image) =>
        $authFetch(mockupEndpoint(options.name, MOCKUP_CAPTURE_SUFFIX), {
          method: "PUT",
          query: {
            page,
            drawing,
            design,
            scheme: taken.scheme,
            locale: locale.value,
          },
          body: image,
          signal: current.signal,
        }),
      )
      .catch(() => releaseCaptureUpload(options.name, page, claim));
  }
  watch(
    () => {
      const first = firstCapture.value;
      return first && JSON.stringify(first);
    },
    () => {
      const first = firstCapture.value;
      if (first) send(first);
    },
    { immediate: true },
  );
  return {
    captures,
    failed: failures.failed,
    /** The canvas's scheme, which {@link keys} are of. */
    scheme,
    keys,
    /** The key each page draws from in the scheme the dashboard is not in; none for a page that draws the same in both. */
    otherKeys,
    /** The pages with no image yet for the scheme the dashboard is not in, in page order. */
    prefetch,
    needsCapture,
    isSettled: persisted.isSettled,
    capture: (page: string, key: string, image: Blob) => {
      const taken =
        keys.value.get(page) === key
          ? scheme.value
          : otherKeys.value.get(page) === key
            ? otherScheme(scheme.value)
            : undefined;
      if (taken === undefined) return;
      const drawn = drawnOf(page);
      storePageCapture(options.name, {
        page,
        scheme: taken,
        key,
        image,
        ...drawn,
      });
      const captured = options.pages.value.find((entry) => entry.id === page);
      if (captured && !options.isReadOnly.value && !isPreviewOnly()) {
        persisted.send(page, taken, key, image, drawn);
      }
    },
    captureFailed: failures.add,
  };
}

/** The captures of an Overview's pages, and what records them. */
export type OverviewCaptures = ReturnType<typeof useOverviewCaptures>;
