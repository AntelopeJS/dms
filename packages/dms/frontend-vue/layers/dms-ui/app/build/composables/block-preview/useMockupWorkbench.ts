import { computed, ref } from "vue";
import type { MockupDataMode, MockupWidth } from "../../utils/mockup";
import { mockupNavigation } from "../../utils/mockupFrame";
import type { MockupMode } from "../../utils/mockupModes";
import { outlineRows } from "../../utils/mockupOutline";
import { useMockupCaptureRelease } from "./useMockupCaptureRelease";
import { useMockupCatalog } from "./useMockupCatalog";
import { useMockupDocument } from "./useMockupDocument";
import { useMockupEditing } from "./useMockupEditing";
import { useMockupGridLayout } from "./useMockupGridLayout";
import { useMockupLocks } from "./useMockupLocks";
import { useMockupOverview } from "./useMockupOverview";
import { useMockupPageFrame } from "./useMockupPageFrame";
import { useMockupPanels } from "./useMockupPanels";
import { useMockupPins } from "./useMockupPins";
import { useMockupRealData } from "./useMockupRealData";
import { useMockupSectionWrites } from "./useMockupSectionWrites";
import { useMockupSession } from "./useMockupSession";
import { useMockupToolModes } from "./useMockupToolModes";
import { useMockupViewerHandoff } from "./useMockupViewerHandoff";
import { useMockupViewerPages } from "./useMockupViewerPages";
import { useMockupViewerShortcuts } from "./useMockupViewerShortcuts";

interface WorkbenchOptions {
  name: string;
  initialWidth?: MockupWidth;
  initialData?: MockupDataMode;
}

/** The mockup on screen: its live session, its spec with undo and its versions, the block catalog, the panels and the frame's width, the page the URL names and the data it reads, and the assistant's handoffs. */
function useWorkbenchMockup(options: WorkbenchOptions, onNotice: () => void) {
  const { $authFetch } = useAuthFetch();
  const config = useDmsRuntimeConfig();

  const session = useMockupSession({
    name: options.name,
    baseURL: config.public.dms?.baseURL?.replace(/\/+$/, "") ?? "",
    authFetch: $authFetch,
  });
  const { state, isConnected, hasRequestFailed } = session;
  useMockupCaptureRelease(options.name, state);
  const heldBlock = ref<string>();
  const { editor, history } = useMockupDocument({
    name: options.name,
    state,
    viewer: session.viewer,
    held: heldBlock,
    onNotice,
  });
  const catalog = useMockupCatalog($authFetch);
  const panels = useMockupPanels();

  const width = ref<MockupWidth>(options.initialWidth ?? "desktop");
  const replacing = ref<string>();
  const showsShortcuts = ref(false);

  const spec = editor.spec;
  const {
    open: openPage,
    close: closePage,
    ...viewed
  } = useMockupViewerPages({ name: options.name, state, history, spec });
  const { currentPage, pages, isOverview } = viewed;
  const dataChoice = useMockupRealData(
    currentPage,
    pages,
    isOverview,
    options.initialData,
  );
  const handoffs = useMockupViewerHandoff({
    name: options.name,
    title: () => viewed.title.value,
    spec,
    currentPage,
    pages,
    catalog,
    isOverview,
  });
  return {
    $authFetch,
    session,
    state,
    isConnected,
    hasRequestFailed,
    heldBlock,
    editor,
    history,
    catalog,
    panels,
    width,
    replacing,
    showsShortcuts,
    spec,
    openPage,
    closePage,
    ...viewed,
    ...dataChoice,
    ...handoffs,
  };
}

type WorkbenchMockup = ReturnType<typeof useWorkbenchMockup>;

/** Editing the spec: the block selected, the locks of the blocks other viewers edit, the edits themselves, and the Overview of every page. */
function useWorkbenchEditing(
  options: WorkbenchOptions,
  mockup: WorkbenchMockup,
) {
  const { state, editor, history, requestedPage } = mockup;
  const selection = ref<string>();
  const locks = useMockupLocks({
    name: options.name,
    authFetch: mockup.$authFetch,
    viewer: mockup.session.viewer,
    presence: mockup.session.presence,
    isConnected: mockup.isConnected,
    ownEdit: editor.ownEdit,
    selection,
    isPending: editor.isPending,
    spec: editor.spec,
    digest: editor.digest,
    held: mockup.heldBlock,
  });
  const editing = useMockupEditing({
    editor,
    catalog: mockup.catalog,
    page: mockup.currentPage,
    pageIndex: mockup.pageIndex,
    openPage: (id) => (requestedPage.value = id),
    revision: computed(() => state.value?.revision),
    selection,
    isHeld: locks.isHeld,
  });
  const overview = useMockupOverview({
    name: options.name,
    isOpen: mockup.isOverview,
    pages: mockup.pages,
    categories: mockup.categories,
    dataMode: mockup.choice,
    drawing: computed(() =>
      history.previewing.value ? undefined : state.value?.firstPageDrawing,
    ),
  });
  return { locks, editing, overview };
}

type WorkbenchEditing = ReturnType<typeof useWorkbenchEditing>;

/** The canvas around the page: its comments and tools, the outline of its blocks, the shortcuts, the preview frame, and the grid its panels leave it. */
function useWorkbenchCanvas(
  mockup: WorkbenchMockup,
  { locks, editing, overview }: WorkbenchEditing,
) {
  const { spec, history, currentPage, isOverview, isReadOnly, isVirtual } =
    mockup;
  const pins = useMockupPins({
    session: mockup.session,
    canvases: computed(() => {
      if (isOverview.value) return overview.canvases.value;
      const page = currentPage.value;
      if (!page) return [];
      return [
        {
          page,
          blocks: editing.rects.value,
          width: frame.frameWidth.value,
          height: frame.frameHeight.value,
          states: frame.sketchStates.of(page.id),
        },
      ];
    }),
    toFrame: (client) =>
      isOverview.value ? overview.toFrame(client) : frame.toFrame(client),
    previewed: computed(() => history.previewing.value?.annotations),
  });
  const { isPreviewing, mode: toolMode } = useMockupToolModes({
    editing,
    pins,
    isOverview,
    post: (message) => frame.bridge.post(message),
    focusCanvas: () => frame.focusCanvas(),
  });

  const rows = computed(() =>
    spec.value
      ? outlineRows(
          spec.value,
          mockup.pageIndex.value,
          mockup.catalog.byType.value,
          locks.holders.value,
        )
      : [],
  );
  const canEdit = computed(
    () =>
      !!spec.value &&
      !isReadOnly.value &&
      !isOverview.value &&
      !isPreviewing.value &&
      !isVirtual.value,
  );
  const navigation = computed(() =>
    mockupNavigation({
      title: mockup.title.value,
      categories: mockup.categories.value,
      pages: mockup.pages.value,
      active: currentPage.value?.id,
      editable: canEdit.value,
      widgets: mockup.shown.value?.sidebar?.widgets,
    }),
  );
  const sections = useMockupSectionWrites({
    spec,
    canEdit,
    edit: editing.edit,
  });
  const shortcuts = useMockupViewerShortcuts({
    editor: mockup.editor,
    editing,
    pins,
    panels: mockup.panels,
    history,
    overview,
    isOverview,
    isReadOnly,
    isPreviewing,
    showsShortcuts: mockup.showsShortcuts,
    closePage: mockup.closePage,
  });

  const frame = useMockupPageFrame({
    editing,
    width: mockup.width,
    shown: mockup.shown,
    pages: mockup.pages,
    currentPage,
    record: mockup.record,
    query: mockup.query,
    realData: mockup.realData,
    navigation,
    isPreviewing,
    openPage: mockup.openPage,
    onSectionEdit: (edit) => sections.write(edit),
    onEscape: () =>
      shortcuts.run(new KeyboardEvent("keydown", { key: "Escape" })),
  });

  const { showsLeft, showsInspector, gridClass } = useMockupGridLayout({
    panels: mockup.panels,
    canEdit,
    isHistoryOpen: history.isOpen,
  });
  return {
    pins,
    isPreviewing,
    toolMode,
    rows,
    /** The editing panels show on the current spec's page view alone: the Overview, Preview, a past version and a generated form page edit nothing. */
    canEdit,
    sections,
    shortcuts,
    frame,
    showsLeft,
    showsInspector,
    gridClass,
  };
}

/**
 * Everything the mockup editor's top bar and modes read: the mockup's
 * session and spec, the mode on screen, and the Pages mode's editing,
 * canvas, Overview, comments and shortcuts. Each part is built once, in this
 * order, by the workbench that draws them.
 */
export function useMockupWorkbench(options: WorkbenchOptions) {
  const mockup = useWorkbenchMockup(options, () => edits.editing.settle());
  const edits = useWorkbenchEditing(options, mockup);
  return {
    mode: ref<MockupMode>("pages"),
    ...mockup,
    ...edits,
    ...useWorkbenchCanvas(mockup, edits),
  };
}

export type MockupWorkbench = ReturnType<typeof useMockupWorkbench>;
