import { computed, ref, shallowRef, type Ref, watch, watchEffect } from "vue";
import { buildCanvasCards } from "../../utils/designComposition";
import type { MockupWidth } from "../../utils/mockup";
import { mockupNavigation } from "../../utils/mockupFrame";
import { mockupPreviewPath } from "../../utils/mockupPreview";
import { followNode } from "./mockupAdoptedPointer";
import { useDesignHealth } from "./useDesignHealth";
import { type WorkbenchDesign, useWorkbenchDesign } from "./useWorkbenchDesign";
import { useMockupBuild } from "./useMockupBuild";
import { useMockupCatalog } from "./useMockupCatalog";
import { useMockupCustomerExport } from "./useMockupCustomerExport";
import { useMockupCustomerImport } from "./useMockupCustomerImport";
import { useMockupDatabase } from "./useMockupDatabase";
import { useMockupDocument } from "./useMockupDocument";
import { useMockupEditing } from "./useMockupEditing";
import { useMockupFlows } from "./useMockupFlows";
import { useMockupLocks } from "./useMockupLocks";
import { useMockupOverview } from "./useMockupOverview";
import { useMockupOwnAgentDraft } from "./useMockupOwnAgentDraft";
import { useMockupPageFrame } from "./useMockupPageFrame";
import { useMockupPanels } from "./useMockupPanels";
import { useMockupPins } from "./useMockupPins";
import { type MockupRoutePage, useMockupRoutePage } from "./useMockupRoutePage";
import { useMockupSearch } from "./useMockupSearch";
import { useMockupSectionWrites } from "./useMockupSectionWrites";
import { useMockupSession } from "./useMockupSession";
import { useMockupSidebars } from "./useMockupSidebars";
import { useMockupSyncFromBuild } from "./useMockupSyncFromBuild";
import { useMockupTenancy } from "./useMockupTenancy";
import { useMockupToolModes } from "./useMockupToolModes";
import { useMockupViewerActivation } from "./useMockupViewerActivation";
import { useMockupViewerExport } from "./useMockupViewerExport";
import { useMockupViewerHandoff } from "./useMockupViewerHandoff";
import { useMockupViewerPages } from "./useMockupViewerPages";
import { useSettledPreviewVariables } from "./useSettledPreviewVariables";
import { useWorkbenchVersions } from "./useWorkbenchVersions";
import { useMockupViewerShortcuts } from "./useMockupViewerShortcuts";
import { useMockupViewerTool } from "./useMockupViewerTool";

interface WorkbenchOptions {
  name: string;
  initialWidth?: MockupWidth;
  /** The tenant SaaS mode starts on, as the page's query names it. */
  initialTenant?: string;
}

function useWorkbenchMockup(
  options: WorkbenchOptions,
  route: MockupRoutePage,
  onNotice: () => void,
) {
  const { $authFetch } = useAuthFetch();
  const config = useDmsRuntimeConfig();

  const session = useMockupSession({
    name: options.name,
    baseURL: config.public.dms?.baseURL?.replace(/\/+$/, "") ?? "",
    authFetch: $authFetch,
  });
  const { state, isConnected, hasRequestFailed } = session;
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
  const converting = ref<string>();
  followNode(editor.adoption, replacing);
  followNode(editor.adoption, converting);
  const showsShortcuts = ref(false);
  const ownAgentDraft = useMockupOwnAgentDraft().take(options.name);
  const showsAgent = ref(ownAgentDraft !== undefined);

  const spec = editor.spec;
  const {
    open: openPage,
    close: closePage,
    ...viewed
  } = useMockupViewerPages({
    name: options.name,
    state,
    history,
    spec,
    route,
  });
  const { viewedPage, pages, isOverview } = viewed;
  const database = useMockupDatabase({ shown: viewed.shown, openPage });
  const previewSrc = computed(() => mockupPreviewPath("page"));
  const tenancy = useMockupTenancy(
    viewed.modules,
    computed(() => viewed.shown.value?.tenants),
    options.initialTenant,
  );
  const pdf = useMockupViewerExport(options.name, tenancy.tenant);
  const customerExport = useMockupCustomerExport({
    name: options.name,
    title: viewed.title,
    tenant: tenancy.tenant,
    pages,
    categories: viewed.categories,
    modules: viewed.modules,
  });
  const { sidebars, sidebarOf } = useMockupSidebars(
    viewed.shown,
    tenancy.tenant,
    pages,
  );
  const syncBuild = useMockupSyncFromBuild({
    name: options.name,
    viewer: session.viewer,
    pages,
    openPage: computed(() =>
      isOverview.value ? undefined : viewedPage.value?.id,
    ),
    isReadOnly: viewed.isReadOnly,
  });
  const handoffs = useMockupViewerHandoff({
    name: options.name,
    title: () => viewed.title.value,
    spec,
    currentPage: viewedPage,
    pages,
    catalog,
    isOverview,
    ownAgentDraft,
  });
  return {
    name: options.name,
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
    converting,
    showsShortcuts,
    showsAgent,
    spec,
    openPage,
    closePage,
    database,
    pdf,
    customerExport,
    previewSrc,
    sidebars,
    sidebarOf,
    syncBuild,
    ...viewed,
    ...tenancy,
    ...handoffs,
  };
}

type WorkbenchMockup = ReturnType<typeof useWorkbenchMockup>;

function useWorkbenchEditing(
  options: WorkbenchOptions,
  mockup: WorkbenchMockup,
  { design, canvasScheme, mode }: WorkbenchDesign,
  showInspector: () => boolean,
) {
  const { state, editor, requestedPage } = mockup;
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
    page: mockup.viewedPage,
    pageIndex: mockup.pageIndex,
    openPage: (id) => {
      if (requestedPage.value !== id) requestedPage.value = id;
    },
    revision: computed(() => state.value?.revision),
    selection,
    onSelect: () => mockup.panels.reveal("right"),
    onOpen: showInspector,
    isHeld: locks.isHeld,
    holders: locks.holders,
  });
  const { previewVariables, isDesignRead } = useSettledPreviewVariables(design);
  const overview = useMockupOverview({
    name: options.name,
    isOpen: computed(() => mockup.isOverview.value && mode.value === "pages"),
    isCovered: mockup.database.isOpen,
    pages: mockup.pages,
    categories: mockup.categories,
    space: mockup.space,
    sidebars: mockup.sidebars,
    modules: mockup.modules,
    isReadOnly: mockup.isReadOnly,
    state,
    variables: previewVariables,
    design: design.writtenDesign,
    scheme: canvasScheme,
  });
  const customerImport = useMockupCustomerImport(
    options.name,
    overview.canvases,
  );
  return {
    locks,
    editing,
    overview,
    flows: useMockupFlows({ ...mockup, mode, overview }),
    previewVariables,
    isDesignRead,
    customerImport,
  };
}

type WorkbenchEditing = ReturnType<typeof useWorkbenchEditing>;

function useWorkbenchActivation(
  mockup: WorkbenchMockup,
  { overview, previewVariables }: WorkbenchEditing,
  { canvasScheme, design }: WorkbenchDesign,
) {
  return useMockupViewerActivation({
    name: mockup.name,
    framePage: mockup.framePage,
    isStoreOpen: mockup.isStoreOpen,
    tenant: mockup.tenant,
    sidebars: mockup.sidebars,
    width: mockup.width,
    document: mockup.previewSrc,
    isRequested: computed(() => mockup.requestedPage.value !== undefined),
    isSettled: overview.isSettled,
    isObscured: mockup.database.isOpen,
    variables: previewVariables,
    design: design.writtenDesign,
    scheme: canvasScheme,
  });
}

/** Which panels show, the sidebar the page frame draws, and the section writes, all of which follow whether the spec can be edited now. */
function useWorkbenchLayout(
  mockup: WorkbenchMockup,
  editing: WorkbenchEditing["editing"],
  isPreviewing: Readonly<Ref<boolean>>,
) {
  const canEdit = computed(
    () =>
      !!mockup.spec.value &&
      !mockup.isReadOnly.value &&
      !mockup.isOverview.value &&
      !mockup.database.isOpen.value &&
      !isPreviewing.value &&
      !mockup.isVirtual.value,
  );
  const navigation = computed(() =>
    mockupNavigation({
      title: mockup.title.value,
      categories: mockup.categories.value,
      pages: mockup.pages.value,
      active: mockup.currentPage.value?.id,
      editable: canEdit.value,
      modules: mockup.modules.value,
      settings: mockup.settings.value,
      absentModules: mockup.absentModules.value,
      isStoreOpen: mockup.isStoreOpen.value,
      ...mockup.sidebarOf(mockup.viewedPage.value?.id),
    }),
  );
  const sections = useMockupSectionWrites({
    spec: mockup.spec,
    canEdit,
    space: computed(() =>
      mockup.isOverview.value
        ? mockup.space.value
        : mockup.viewedPage.value?.space,
    ),
    edit: editing.edit,
  });
  return { canEdit, navigation, sections };
}

function useWorkbenchCanvas(
  mockup: WorkbenchMockup,
  edits: WorkbenchEditing,
  studio: WorkbenchDesign,
  keys: { openSearch: () => void; closePanel: () => boolean },
) {
  const { editing, overview, previewVariables, isDesignRead } = edits;
  const { spec, history, viewedPage, isOverview, isReadOnly, database } =
    mockup;
  const pins = useMockupPins({
    session: mockup.session,
    spec,
    canvases: computed(() => {
      if (isOverview.value) return overview.canvases.value;
      const page = viewedPage.value;
      if (!page) return [];
      return [
        {
          page,
          blocks: editing.rects.value,
          width: frame.frameWidth.value,
          height: frame.frameHeight.value,
          pageHeight: frame.pageHeightOf(overview.heightOf(page.id)),
          states: frame.sketchStates.of(page.id),
          pageState: mockup.pageState.value?.name,
        },
      ];
    }),
    toFrame: (client) =>
      isOverview.value ? overview.toFrame(client) : frame.toFrame(client),
    previewed: computed(() => history.previewing.value?.annotations),
  });
  const viewerTool = useMockupViewerTool({
    isPlacing: pins.isPlacing,
    isActive: computed(() => {
      if (studio.mode.value === "pages") return !database.isOpen.value;
      return studio.mode.value !== "build";
    }),
  });
  watch([studio.mode, database.isOpen], () => {
    if (overview.isolated.value !== undefined) overview.isolate(undefined);
  });
  const { isPreviewing, mode: toolMode } = useMockupToolModes({
    name: mockup.name,
    editing,
    pins,
    isOverview,
    post: (message) => frame.bridge.post(message),
    focusCanvas: () => frame.focusCanvas(),
  });

  const layout = useWorkbenchLayout(mockup, editing, isPreviewing);
  const { canEdit, navigation, sections } = layout;
  const shortcuts = useMockupViewerShortcuts({
    editor: mockup.editor,
    editing,
    pins,
    panels: mockup.panels,
    history,
    overview,
    isOverview,
    isDatabase: database.isOpen,
    isReadOnly,
    isPreviewing,
    showsShortcuts: mockup.showsShortcuts,
    ...keys,
    chooseTool: (tool) => viewerTool.choose(tool),
    closePage: mockup.closePage,
    closeBuild: () => (studio.mode.value = "pages"),
    stepBackDatabase: database.stepBack,
    closeDatabase: database.close,
    page: () => frame.pageCamera,
    flows: edits.flows,
    ...studio,
  });

  const activation = useWorkbenchActivation(mockup, edits, studio);

  const frame = useMockupPageFrame({
    name: mockup.name,
    editing,
    tool: viewerTool,
    width: mockup.width,
    shown: mockup.shown,
    pages: mockup.pages,
    currentPage: mockup.framePage,
    spec,
    isEditPending: mockup.editor.isPending,
    requested: mockup.requestedPage,
    record: mockup.record,
    query: mockup.query,
    tenant: mockup.tenant,
    navigation,
    isStoreOpen: mockup.isStoreOpen,
    isPreviewing,
    isResizing: mockup.panels.isResizing,
    variables: previewVariables,
    isDesignRead,
    scheme: studio.canvasScheme,
    fixedScheme: studio.fixedScheme,
    openPage: mockup.openPage,
    onDrawn: activation.acknowledge,
    onPosted: activation.posted,
    onTenant: mockup.pickTenant,
    onModules: mockup.openStore,
    onSectionEdit: (edit) =>
      sections.writeListed(edit, navigation.value.sections),
    onEscape: () =>
      shortcuts.run(new KeyboardEvent("keydown", { key: "Escape" })),
  });

  return {
    pins,
    viewerTool,
    isPreviewing,
    toolMode,
    activation,
    /** The editing panels show on the current spec's page view alone: the Overview, Preview, a past version and a generated form page edit nothing. */
    canEdit,
    sections,
    shortcuts,
    frame,
    /** The CSS variables every preview of the mockup draws with, over the stylesheet's: a design system the editor has not written yet. */
    previewVariables,
  };
}

/**
 * Everything the mockup editor's top bar and modes read: the mockup's session
 * and spec, the current mode, the project's design system and its health, and
 * what the Pages mode edits and draws. Health and the histories float over a
 * canvas one at a time, so opening one closes the others.
 * `isPageOpen` tells whether a page of the spec is on screen: not the
 * Overview, the DB explorer, nor another mode than Pages.
 */
export function useMockupWorkbench(options: WorkbenchOptions) {
  const route = useMockupRoutePage();
  const cards = shallowRef(buildCanvasCards([], []));
  const mockup = useWorkbenchMockup(options, route, () =>
    edits.editing.settle(),
  );
  const studio = useWorkbenchDesign(options.name, route, cards, mockup.editor);
  watchEffect(() => {
    cards.value = buildCanvasCards(
      mockup.catalog.blocks.value,
      mockup.state.value?.moduleComponents ?? [],
    );
  });
  function focusSpec(pointer: string): void {
    mockup.database.close();
    mockup.panels.reveal("right");
    canvas.frame.focusWarning({ path: pointer });
  }
  const health = useDesignHealth({
    design: studio.design,
    canvasValues: studio.canvasValues,
    issues: mockup.issues,
    warnings: mockup.warnings,
    spec: mockup.spec,
    catalog: mockup.catalog.byType,
    mode: studio.mode,
    canvasScheme: studio.canvasScheme,
    land: studio.components.land,
    leaveFocus: () => {
      studio.components.focusNode.value = undefined;
    },
    focusSpec,
  });
  const showInspector = (): boolean => {
    const wasShown = !mockup.panels.layouts.right.collapsed.value;
    mockup.panels.reveal("right");
    return !wasShown;
  };
  const edits = useWorkbenchEditing(options, mockup, studio, showInspector);
  const canvas = useWorkbenchCanvas(mockup, edits, studio, {
    openSearch: () => search.open(),
    closePanel: () => versions.closePanel(),
  });
  const search = useMockupSearch({
    ...mockup,
    ...studio,
    ...edits,
    ...canvas,
  });
  const versions = useWorkbenchVersions({
    authFetch: mockup.$authFetch,
    history: mockup.history,
    design: studio.design,
    mode: studio.mode,
    health,
  });
  const { designVersions } = versions;
  const building = useMockupBuild({
    ...mockup,
    mode: studio.mode,
    pins: canvas.pins,
    focusSpec,
    authFetch: mockup.$authFetch,
    run: mockup.session.build,
    annotations: mockup.session.annotations,
    builds: mockup.syncBuild.builds,
    open: () => {
      mockup.history.backToCurrent();
      route.openBuild();
    },
  });
  const isPageOpen = computed(
    () =>
      studio.mode.value === "pages" &&
      !mockup.isOverview.value &&
      !mockup.database.isOpen.value &&
      mockup.pages.value.length > 0,
  );
  return {
    ...studio,
    ...mockup,
    ...edits,
    health,
    designVersions,
    isPageOpen,
    search,
    building,
    ...canvas,
  };
}

export type MockupWorkbench = ReturnType<typeof useMockupWorkbench>;
