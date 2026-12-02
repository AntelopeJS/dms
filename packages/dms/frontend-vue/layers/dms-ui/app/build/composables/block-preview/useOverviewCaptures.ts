import { computed, onBeforeUnmount, shallowRef, watch, type Ref } from "vue";
import type { PreviewTheme } from "../../utils/blockPreview";
import type { PreviewVariables } from "../../utils/blockPreviewMessages";
import {
  MOCKUP_CAPTURE_SUFFIX,
  mockupEndpoint,
  type MockupDataMode,
  type MockupPageState,
} from "../../utils/mockup";
import {
  captureKey,
  claimCaptureUpload,
  mockupCaptures,
  releaseCaptureUpload,
  storePageCapture,
  type CapturedLayout,
} from "../../utils/mockupCaptures";
import { readsRealData } from "../../utils/mockupRealData";

/** How long a page whose capture failed waits before its live frame is asked again: a slow page or a busy machine may draw it next time. */
const CAPTURE_RETRY_MS = 60_000;

/** What the captures of an Overview are kept by. */
export interface OverviewCaptureOptions {
  /** The mockup's name, which the captures are kept under. */
  name: string;
  /** Whether the Overview is on screen: opening it again asks again for the captures that failed. */
  isOpen: Readonly<Ref<boolean>>;
  /** The pages, whose keys the captures are current for. */
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  /** The developer's Real data choice, if any: each page is captured by it. */
  dataMode: Readonly<Ref<MockupDataMode | undefined>>;
  /** What draws the first page of `pages` as the server holds the spec, or undefined while `pages` are not the spec's own, as when a past version is previewed: nothing is sent then. */
  drawing: Readonly<Ref<string | undefined>>;
  /** The CSS variables the live frames draw with, which a capture is current for. */
  variables: Readonly<Ref<PreviewVariables>>;
  /** The canvas's scheme, which a capture is current for. */
  scheme: Readonly<Ref<PreviewTheme>>;
}

/**
 * The images of the pages, which show a page whose frame is not drawn live:
 * kept by mockup, outside the viewer, which the dashboard builds again on a
 * step of the browser's history, so a viewer built again finds them, with
 * the height and blocks each page had when it was captured. A capture is
 * current while its key is the page's own, which leaves out the sidebar, so
 * changing one page recaptures that page alone. A page whose live frame
 * could not draw its image is not asked again for the same key until
 * {@link CAPTURE_RETRY_MS} passed, or the Overview opens again. The capture
 * of the first page, once current and drawn from fixtures, is also sent to
 * the server with the drawing it shows, which keeps it beside the spec for
 * the cards of the Mockups page, and refuses it when the spec changed since.
 * The same capture is sent again when the drawing moves without its key. A
 * drawing of real rows, or one drawn with CSS variables the editor has not
 * written yet, is never sent, since `mockups/` is committed and read by the
 * AI. A newer capture cancels the send of an older one, a failed send
 * is dropped, and a send outlives the Overview.
 */
export function useOverviewCaptures(
  options: OverviewCaptureOptions,
  drawnOf: (page: string) => CapturedLayout,
) {
  const captures = mockupCaptures(options.name);
  const { $authFetch } = useAuthFetch();
  let upload: AbortController | undefined;
  const failed = shallowRef<ReadonlyMap<string, string>>(new Map());
  const retries = new Set<ReturnType<typeof setTimeout>>();
  function forget(page: string, key: string): void {
    if (failed.value.get(page) !== key) return;
    const next = new Map(failed.value);
    next.delete(page);
    failed.value = next;
  }
  watch(options.isOpen, () => {
    if (failed.value.size) failed.value = new Map();
  });
  onBeforeUnmount(() => {
    for (const retry of retries) clearTimeout(retry);
  });
  const keys = computed(
    () =>
      new Map(
        options.pages.value.map((page) => [
          page.id,
          captureKey(
            page,
            readsRealData(page, options.dataMode.value),
            options.variables.value,
            options.scheme.value,
          ),
        ]),
      ),
  );
  const firstCapture = computed(() => {
    const first = options.pages.value[0];
    const drawing = options.drawing.value;
    if (
      !first ||
      !drawing ||
      readsRealData(first, options.dataMode.value) ||
      Object.keys(options.variables.value).length > 0
    )
      return undefined;
    const page = first.id;
    const key = keys.value.get(page);
    return key !== undefined && captures.value.get(page)?.key === key
      ? { page, key, drawing }
      : undefined;
  });
  function send(page: string, key: string, drawing: string): void {
    const url = captures.value.get(page)?.url;
    const claim = JSON.stringify([key, drawing]);
    if (!url || !claimCaptureUpload(options.name, page, claim)) return;
    upload?.abort();
    const current = new AbortController();
    upload = current;
    fetch(url, { signal: current.signal })
      .then((response) => response.blob())
      .then((image) =>
        $authFetch(mockupEndpoint(options.name, MOCKUP_CAPTURE_SUFFIX), {
          method: "PUT",
          query: { page, drawing },
          body: image,
          signal: current.signal,
        }),
      )
      .catch(() => releaseCaptureUpload(options.name, page, claim));
  }
  watch(
    () => {
      const first = firstCapture.value;
      return first && JSON.stringify([first.page, first.key, first.drawing]);
    },
    () => {
      const first = firstCapture.value;
      if (first) send(first.page, first.key, first.drawing);
    },
    { immediate: true },
  );
  return {
    captures,
    failed,
    keys,
    needsCapture: (page: string, key: string) =>
      captures.value.get(page)?.key !== key && failed.value.get(page) !== key,
    capture: (page: string, key: string, image: Blob) =>
      storePageCapture(options.name, page, key, image, drawnOf(page)),
    captureFailed: (page: string, key: string) => {
      failed.value = new Map(failed.value).set(page, key);
      const retry = setTimeout(() => {
        retries.delete(retry);
        forget(page, key);
      }, CAPTURE_RETRY_MS);
      retries.add(retry);
    },
  };
}

/** The captures of an Overview's pages, and what records them. */
export type OverviewCaptures = ReturnType<typeof useOverviewCaptures>;
