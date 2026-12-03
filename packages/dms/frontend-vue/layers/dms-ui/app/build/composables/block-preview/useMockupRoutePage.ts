import { router as inertiaRouter } from "@inertiajs/vue3";
import {
  computed,
  onBeforeUnmount,
  onMounted,
  type WritableComputedRef,
  type ComputedRef,
} from "vue";
import { readQueryValue } from "../../utils/mockup";
import {
  mockupPageQuery,
  RECORD_QUERY,
  STORE_QUERY,
} from "../../utils/mockupLinks";
import { detach } from "../detach";

const PAGE_QUERY = "page";

/**
 * The state of each history entry of the viewer: no `page`, so Inertia has no
 * page to draw again when back or forward returns to it, which would remount
 * the viewer and lose its state (Preview, the panels). It finds the entry
 * missing and visits its URL with `preserveState`, and the viewer stays.
 */
const VIEWER_ENTRY_STATE = { dmsMockupViewer: true };

/** The page the viewer shows, and the row it shows it on. */
export interface MockupRoutePage {
  /** The id of the page asked for, none for the Overview; setting it opens that page on no row. */
  page: WritableComputedRef<string | undefined>;
  /** The row a link from a row passed the page. */
  record: ComputedRef<string | undefined>;
  /** The query of the page on screen: the URL's, without what the viewer reads itself. */
  query: ComputedRef<Record<string, string> | undefined>;
  /** Whether the module store is open in place of a page. */
  isStoreOpen: ComputedRef<boolean>;
  /** Opens the page `id`, on the row `record` when a link names one; no `id` opens the Overview. */
  open: (id: string | undefined, record?: string) => void;
  /** Opens the module store. */
  openStore: () => void;
}

/**
 * The page on screen and its row as the URL's `?page=` and `?record=`, and
 * whether the module store is open as its `?store=`: each page opened, the
 * store opened and each return to the Overview is a new entry of the
 * browser's history, so back and forward step through them, in the viewer on
 * screen: Inertia writes its page in each entry it moves to, and the viewer
 * takes it out ({@link VIEWER_ENTRY_STATE}).
 */
export function useMockupRoutePage(): MockupRoutePage {
  const route = useDmsRoute();
  const router = useDmsRouter();

  function go(query: Record<string, string>): void {
    const kept = Object.fromEntries(
      Object.entries(route.query).filter(
        ([key]) =>
          key !== PAGE_QUERY && key !== RECORD_QUERY && key !== STORE_QUERY,
      ),
    );
    detach(
      router.push({ query: { ...kept, ...query } }).then(forgetInertiaPage),
    );
  }

  function open(id: string | undefined, record?: string): void {
    go({
      ...(id !== undefined && { [PAGE_QUERY]: id }),
      ...(record !== undefined && { [RECORD_QUERY]: record }),
    });
  }

  let viewerPath: string | undefined;
  function forgetInertiaPage(): void {
    if (window.location.pathname !== viewerPath) return;
    window.history.replaceState(VIEWER_ENTRY_STATE, "", window.location.href);
  }

  let stopForgetting: (() => void) | undefined;
  onMounted(() => {
    viewerPath = window.location.pathname;
    forgetInertiaPage();
    stopForgetting = inertiaRouter.on("finish", forgetInertiaPage);
  });
  onBeforeUnmount(() => stopForgetting?.());

  return {
    page: computed({
      get: () => readQueryValue(route.query[PAGE_QUERY]),
      set: (id) => open(id),
    }),
    record: computed(() => readQueryValue(route.query[RECORD_QUERY])),
    query: computed(() => mockupPageQuery(route.query)),
    isStoreOpen: computed(
      () => readQueryValue(route.query[STORE_QUERY]) !== undefined,
    ),
    open,
    openStore: () => go({ [STORE_QUERY]: "1" }),
  };
}
