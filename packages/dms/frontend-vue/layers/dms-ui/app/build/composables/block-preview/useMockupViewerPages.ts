import { computed, type Ref, type ShallowRef } from "vue";
import { isString } from "../../../../../dms-core/app/utils/type-check";
import type { MockupPageState, MockupState } from "../../utils/mockup";
import {
  modulePageStates,
  settingsPageStates,
} from "../../utils/mockupSettings";
import { editedIndex, type MockupSpecDocument } from "../../utils/mockupSpec";
import { withDisplayTitles } from "../../utils/mockupTitles";
import type { MockupRoutePage } from "./useMockupRoutePage";
import type { MockupVersions } from "./useMockupVersions";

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

/** The ids of the pages the spec's pages extend: an extension stands for its target, so the target is not drawn beside it. */
function extendedIds(pages: readonly MockupPageState[]): Set<string> {
  return new Set(
    pages.flatMap(({ place }) =>
      place.kind === "extension" ? [place.target] : [],
    ),
  );
}

/** The pages the installed modules own, without one whose id `drawn` already has or one a page of `drawn` extends. */
function newModulePages(
  state: MockupState | undefined,
  drawn: readonly MockupPageState[],
): MockupPageState[] {
  const taken = new Set(drawn.map((page) => page.id));
  const extended = extendedIds(drawn);
  return modulePageStates(state?.modules, state?.modulePages).filter(
    (page) => !taken.has(page.id) && !extended.has(page.id),
  );
}

/**
 * What the viewer draws, and which page of it. The state is the previewed
 * version's, else the current one's. Each page's title is the translated text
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
  } = options.route;
  const { processI18n } = useTranslation();
  const shown = computed(
    () => options.history.previewing.value?.state ?? options.state.value,
  );
  const pages = computed(() => {
    const specPages = shown.value?.pages ?? [];
    const extended = extendedIds(specPages);
    const drawn = [
      ...specPages,
      ...settingsPageStates(shown.value?.settings).filter(
        (page) => !extended.has(page.id),
      ),
    ];
    return withDisplayTitles(
      [...drawn, ...newModulePages(shown.value, drawn)],
      (text) => processI18n(text),
    );
  });
  const currentPage = computed(
    () =>
      pages.value.find((entry) => entry.id === requestedPage.value) ??
      pages.value[0],
  );
  const isReadOnly = computed(
    () => options.history.previewing.value !== undefined,
  );
  const isOverview = computed(
    () => requestedPage.value === undefined && !isStoreOpen.value,
  );
  return {
    shown,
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
