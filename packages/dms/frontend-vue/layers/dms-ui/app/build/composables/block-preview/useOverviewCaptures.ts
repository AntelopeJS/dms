import { computed, onBeforeUnmount, shallowRef, watch, type Ref } from "vue";
import {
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

/** The path under a mockup's endpoint that stores the image of its first page. */
const CAPTURE_SUFFIX = "/capture";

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
}

/**
 * The images of the pages, which show a page whose frame is not drawn live:
 * kept by mockup, outside the viewer, which the dashboard builds again on a
 * step of the browser's history, so a viewer built again finds them, with
 * the height and blocks each page had when it was captured. A capture is
 * current while its key is the page's own, which leaves out the sidebar, so
 * changing one page recaptures that page alone. A page whose live frame could
 * not draw its image is not asked again for the same key until
 * {@link CAPTURE_RETRY_MS} passed, or the Overview opens again. The capture
 * of the first page, once current, is also sent to the server, which keeps it
 * beside the spec for the cards of the Mockups page; a failed send is dropped.
 */
export function useOverviewCaptures(
  options: OverviewCaptureOptions,
  drawnOf: (page: string) => CapturedLayout,
) {
  const captures = mockupCaptures(options.name);
  const { $authFetch } = useAuthFetch();
  const uploads = new AbortController();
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
    uploads.abort();
    for (const retry of retries) clearTimeout(retry);
  });
  const keys = computed(
    () =>
      new Map(
        options.pages.value.map((page) => [
          page.id,
          captureKey(page, readsRealData(page, options.dataMode.value)),
        ]),
      ),
  );
  const firstCapture = computed(() => {
    const page = options.pages.value[0]?.id;
    if (page === undefined) return undefined;
    const key = keys.value.get(page);
    return key !== undefined && captures.value.get(page)?.key === key
      ? { page, key }
      : undefined;
  });
  function upload(page: string, key: string): void {
    const url = captures.value.get(page)?.url;
    if (!url || !claimCaptureUpload(options.name, page, key)) return;
    fetch(url, { signal: uploads.signal })
      .then((response) => response.blob())
      .then((image) =>
        $authFetch(mockupEndpoint(options.name, CAPTURE_SUFFIX), {
          method: "PUT",
          query: { page },
          body: image,
          signal: uploads.signal,
        }),
      )
      .catch(() => releaseCaptureUpload(options.name, page, key));
  }
  watch(
    () => {
      const first = firstCapture.value;
      return first && JSON.stringify([first.page, first.key]);
    },
    () => {
      const first = firstCapture.value;
      if (first) upload(first.page, first.key);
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
