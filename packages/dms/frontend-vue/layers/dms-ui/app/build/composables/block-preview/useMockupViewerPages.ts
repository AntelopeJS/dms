import { computed, type Ref, type ShallowRef } from "vue";
import { isString } from "../../../../../dms-core/app/utils/type-check";
import type { MockupState } from "../../utils/mockup";
import { drawnPagesOf } from "../../utils/mockupDrawnPages";
import { pageInState, pageStateOf } from "../../utils/mockupPageStates";
import { editedIndex, type MockupSpecDocument } from "../../utils/mockupSpec";
import type { MockupRoutePage } from "./useMockupRoutePage";
import type { MockupVersions } from "./useMockupVersions";
import { useAskedVersion } from "./useVersionDrawing";

interface ViewerPagesOptions {
  /** The mockup's folder name, its title when nothing else names one. */
  name: string;
  /** The compiled state the stream last sent. */
  state: Readonly<ShallowRef<MockupState | undefined>>;
  history: MockupVersions;
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  /** The page, its row and the editor's mode as the URL names them. */
  route: MockupRoutePage;
}

/**
 * What the viewer draws, and which page of it. The state is the previewed
 * version's, else the current one's, and none until the version
 * `?version=` asks for is shown with its design (`useAskedVersion`). Each page's title is the translated text
 * of its i18n key, so one title reaches every surface. The URL names the page, none for the
 * Overview, which is the mockup's home: it is the mode while the URL names no
 * page and the module store is not open, the pages loading included, so no
 * page's tools show before one is opened. Each page opened, the store opened
 * and each return to the Overview is a new entry of the browser's history.
 */
export function useMockupViewerPages(options: ViewerPagesOptions) {
  const {
    page: requestedPage,
    record,
    query,
    isStoreOpen,
    open,
    openStore,
    state: requestedState,
    space: requestedSpace,
  } = options.route;
  const { processI18n } = useTranslation();
  const asked = useAskedVersion(options.history);
  const shown = computed(() =>
    asked.held.value
      ? undefined
      : (options.history.previewing.value?.state ?? options.state.value),
  );
  const pages = computed(() =>
    drawnPagesOf(shown.value, (text) => processI18n(text)),
  );
  const shownPage = computed(
    () =>
      pages.value.find((entry) => entry.id === requestedPage.value) ??
      pages.value[0],
  );
  const currentPage = computed(
    () => shownPage.value && pageInState(shownPage.value, requestedState.value),
  );
  const isReadOnly = computed(
    () => options.history.previewing.value !== undefined,
  );
  const isOverview = computed(
    () => requestedPage.value === undefined && !isStoreOpen.value,
  );
  const spaces = computed(() => shown.value?.spaces ?? []);
  return {
    shown,
    asked,
    isReadOnly,
    /** The title of the previewed version; else the spec's, as edited now; else the compiled one, else the mockup's folder name. */
    title: computed(() => {
      if (isReadOnly.value) return shown.value?.title || options.name;
      const written = options.spec.value?.title;
      return (
        (isString(written) && written) ||
        options.state.value?.title ||
        options.name
      );
    }),
    pages,
    categories: computed(() => shown.value?.categories ?? []),
    spaces,
    /** The space the diagram and the search show: the one the URL names, while the mockup has it and another; none shows every page. */
    space: computed({
      get: () => {
        const asked = requestedSpace.value;
        return spaces.value.length > 1 &&
          spaces.value.some(({ id }) => id === asked)
          ? asked
          : undefined;
      },
      set: (id: string | undefined) => {
        requestedSpace.value = id;
      },
    }),
    /** The flow the Flows tab shows, as the URL names it: none for the first of its list. */
    flow: options.route.flow,
    modules: computed(() => shown.value?.modules ?? []),
    settings: computed(() => shown.value?.settings),
    absentModules: computed(() => shown.value?.absentModules),
    issues: computed(() => shown.value?.issues ?? []),
    warnings: computed(() => shown.value?.warnings ?? []),
    requestedPage,
    record,
    query,
    open,
    openStore,
    isStoreOpen,
    currentPage,
    /** The state the page on screen is drawn in: the one the URL names, when the page has it; none for the page itself. */
    pageState: computed(() =>
      shownPage.value
        ? pageStateOf(shownPage.value, requestedState.value)
        : undefined,
    ),
    /** The states of the page on screen, in the spec's order. */
    pageStates: computed(() => shownPage.value?.states ?? []),
    /** Draws the page on screen in its state `name`, or as itself when undefined. */
    pickState: (name: string | undefined) => {
      requestedState.value = name;
    },
    /** The page the viewer works on: the current one, none while the module store is open, which no page's rows, edits or hand-offs belong to. */
    viewedPage: computed(() =>
      isStoreOpen.value ? undefined : currentPage.value,
    ),
    /** The page the page view's frame is handed: none while the Overview shows, so the frame, which boots once and stays, draws nothing then and has no page to boot for. */
    framePage: computed(() =>
      isOverview.value ? undefined : currentPage.value,
    ),
    isOverview,
    /** Whether the canvas shows the empty state: the mockup has no page of its own (settings pages are the project's), and no settings page is asked for. */
    isEmpty: computed(
      () =>
        !shown.value?.pages.length &&
        !pages.value.some((page) => page.id === requestedPage.value),
    ),
    /** The index of the current page in the spec. */
    pageIndex: computed(() =>
      editedIndex(options.spec.value, currentPage.value?.id),
    ),
    /** A table's generated form page, a settings or module page, or the module store: the mockup draws it, no spec page holds it, so nothing on it is edited. A page of them, the store excepted, is commented as a whole. */
    isVirtual: computed(
      () => isStoreOpen.value || currentPage.value?.generated === true,
    ),
    /** Closes the page on screen: back to the Overview, as a new entry of the browser's history. */
    close: () => open(undefined),
  };
}
