import { watchDebounced } from "@vueuse/core";
import {
  computed,
  onMounted,
  ref,
  shallowRef,
  type Ref,
  onBeforeUnmount,
  watch,
} from "vue";
import type { PreviewVariables } from "../../utils/blockPreviewMessages";
import type { DesignScheme } from "../../utils/designSystem";
import type { MockupDataMode, MockupWidth } from "../../utils/mockup";
import { mockupNavigation } from "../../utils/mockupFrame";
import { mockupWorkspace } from "../../utils/mockupTenancy";
import { selfContained } from "../../utils/schemeDeclarations";
import { currentSketchScheme } from "../../utils/sketch";
import { applyDraftFaces } from "./previewVariables";
import { useDesignHealth } from "./useDesignHealth";
import { useDesignStart } from "./useDesignStart";
import { useDesignSystem } from "./useDesignSystem";
import { useMockupCatalog } from "./useMockupCatalog";
import { useMockupDatabase } from "./useMockupDatabase";
import { useMockupDocument } from "./useMockupDocument";
import { useMockupEditing } from "./useMockupEditing";
import { useMockupGridLayout } from "./useMockupGridLayout";
import { useMockupLocks } from "./useMockupLocks";
import { useMockupOverview } from "./useMockupOverview";
import { useMockupPageFrame } from "./useMockupPageFrame";
import { useMockupPanels } from "./useMockupPanels";
import { useMockupPins } from "./useMockupPins";
import { useMockupRealData } from "./useMockupRealData";
import { type MockupRoutePage, useMockupRoutePage } from "./useMockupRoutePage";
import { useMockupSectionWrites } from "./useMockupSectionWrites";
import { useMockupSession } from "./useMockupSession";
import { useMockupTenancy } from "./useMockupTenancy";
import { useMockupToolModes } from "./useMockupToolModes";
import { useMockupViewerActivation } from "./useMockupViewerActivation";
import { useMockupViewerExport } from "./useMockupViewerExport";
import { useMockupViewerHandoff } from "./useMockupViewerHandoff";
import { useComponentsCanvas } from "./useComponentsCanvas";
import { useMockupViewerPages } from "./useMockupViewerPages";
import { useMockupViewerShortcuts } from "./useMockupViewerShortcuts";
import { useSchemeDeclarations } from "./useSchemeDeclarations";

/**
 * How long the previews wait for a change being made to settle before they
 * are posted its variables, and the longest they wait during a drag: each
 * post draws every live frame again and re-keys the Overview's captures.
 */
export const PREVIEW_POST_DEBOUNCE_MS = 60;
export const PREVIEW_POST_MAX_WAIT_MS = 150;

interface WorkbenchOptions {
  name: string;
  initialWidth?: MockupWidth;
  initialData?: MockupDataMode;
  /** The tenant SaaS mode starts on, when the page's query names one. */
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
  const showsShortcuts = ref(false);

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
  const { currentPage, viewedPage, framePage, pages, isOverview } = viewed;
  const database = useMockupDatabase({
    name: options.name,
    shown: viewed.shown,
    current: state,
    openPage,
    authFetch: $authFetch,
  });
  const dataChoice = useMockupRealData(
    currentPage,
    computed(() => (viewed.isStoreOpen.value ? undefined : framePage.value)),
    pages,
    isOverview,
    options.initialData,
  );
  const tenancy = useMockupTenancy(
    viewed.modules,
    computed(() => viewed.shown.value?.tenants),
    options.initialTenant,
  );
  const pdf = useMockupViewerExport(options.name, tenancy.tenant);
  const handoffs = useMockupViewerHandoff({
    name: options.name,
    title: () => viewed.title.value,
    spec,
    currentPage: viewedPage,
    pages,
    catalog,
    isOverview,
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
    spec,
    openPage,
    closePage,
    database,
    pdf,
    ...viewed,
    ...dataChoice,
    ...tenancy,
    ...handoffs,
  };
}

type WorkbenchMockup = ReturnType<typeof useWorkbenchMockup>;

/** The editor's mode, light or dark for its canvas alone, the project's design system, which every mode reads, and its start screen. */
function useWorkbenchDesign(name: string, route: MockupRoutePage) {
  const { $authFetch } = useAuthFetch();
  const appConfig = useDmsAppConfig();
  const design = useDesignSystem({
    authFetch: $authFetch,
    logoUrl: (scheme) => appConfig.branding?.logo?.default[scheme],
    mockup: name,
    base: import.meta.env.BASE_URL,
  });
  watch(design.draftAssets, (assets) => applyDraftFaces(assets?.faces));
  onBeforeUnmount(() => applyDraftFaces(undefined));
  const canvasScheme = ref<DesignScheme>("light");
  onMounted(() => {
    canvasScheme.value = currentSketchScheme();
    design.load().catch(() => undefined);
  });
  const declarations = useSchemeDeclarations(design.snapshot);
  const canvasValues = computed(
    () =>
      design.shown.value &&
      selfContained(declarations.value, design.shown.value),
  );
  const designStart = useDesignStart(design, $authFetch);
  const { mode, component, focus } = route;
  const components = useComponentsCanvas({ name, mode, component, focus });
  return { mode, canvasScheme, design, designStart, components, canvasValues };
}

type WorkbenchDesign = ReturnType<typeof useWorkbenchDesign>;

function useWorkbenchEditing(
  options: WorkbenchOptions,
  mockup: WorkbenchMockup,
  { design, canvasScheme }: WorkbenchDesign,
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
    openPage: (id) => (requestedPage.value = id),
    revision: computed(() => state.value?.revision),
    selection,
    isHeld: locks.isHeld,
    holders: locks.holders,
  });
  const previewVariables = shallowRef<PreviewVariables>({});
  watchDebounced(
    design.previewVariables,
    (variables) => {
      if (
        JSON.stringify(variables) !== JSON.stringify(previewVariables.value)
      ) {
        previewVariables.value = variables;
      }
    },
    { debounce: PREVIEW_POST_DEBOUNCE_MS, maxWait: PREVIEW_POST_MAX_WAIT_MS },
  );
  const overview = useMockupOverview({
    name: options.name,
    isOpen: mockup.isOverview,
    pages: mockup.pages,
    categories: mockup.categories,
    dataMode: mockup.choice,
    modules: mockup.modules,
    isReadOnly: mockup.isReadOnly,
    state,
    variables: previewVariables,
    scheme: canvasScheme,
  });
  return { locks, editing, overview, previewVariables };
}

type WorkbenchEditing = ReturnType<typeof useWorkbenchEditing>;

/** The sidebar the page frame draws: the mockup's pages, sections and modules, editable while the page is. */
function workbenchNavigation(mockup: WorkbenchMockup, editable: boolean) {
  return mockupNavigation({
    title: mockup.title.value,
    categories: mockup.categories.value,
    pages: mockup.pages.value,
    active: mockup.currentPage.value?.id,
    editable,
    widgets: mockup.shown.value?.sidebar?.widgets,
    modules: mockup.modules.value,
    settings: mockup.settings.value,
    isStoreOpen: mockup.isStoreOpen.value,
    workspace: mockupWorkspace(
      mockup.shown.value,
      mockup.tenant.value,
      mockup.viewedPage.value?.id,
    ),
  });
}

function useWorkbenchActivation(
  mockup: WorkbenchMockup,
  { overview, previewVariables }: WorkbenchEditing,
  { canvasScheme }: WorkbenchDesign,
) {
  return useMockupViewerActivation({
    name: mockup.name,
    framePage: mockup.framePage,
    isStoreOpen: mockup.isStoreOpen,
    tenant: mockup.tenant,
    realData: mockup.realData,
    width: mockup.width,
    document: mockup.previewSrc,
    isRequested: computed(() => mockup.requestedPage.value !== undefined),
    isSettled: overview.isSettled,
    variables: previewVariables,
    scheme: canvasScheme,
  });
}

/** The editing panels show on the current spec's page view alone: the Overview, the DB explorer, Preview, a past version and a generated form page edit nothing. */
function canEditPage(
  mockup: WorkbenchMockup,
  isPreviewing: Readonly<Ref<boolean>>,
) {
  return computed(
    () =>
      !!mockup.spec.value &&
      !mockup.isReadOnly.value &&
      !mockup.isOverview.value &&
      !mockup.database.isOpen.value &&
      !isPreviewing.value &&
      !mockup.isVirtual.value,
  );
}

function useWorkbenchCanvas(
  mockup: WorkbenchMockup,
  edits: WorkbenchEditing,
  studio: WorkbenchDesign,
) {
  const { editing, overview, previewVariables } = edits;
  const { spec, history, viewedPage, isOverview, isReadOnly, database } =
    mockup;
  const pins = useMockupPins({
    session: mockup.session,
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
          states: frame.sketchStates.of(page.id),
        },
      ];
    }),
    toFrame: (client) =>
      isOverview.value ? overview.toFrame(client) : frame.toFrame(client),
    previewed: computed(() => history.previewing.value?.annotations),
  });
  const { isPreviewing, mode: toolMode } = useMockupToolModes({
    name: mockup.name,
    editing,
    pins,
    isOverview,
    post: (message) => frame.bridge.post(message),
    focusCanvas: () => frame.focusCanvas(),
  });

  const canEdit = canEditPage(mockup, isPreviewing);
  const navigation = computed(() => workbenchNavigation(mockup, canEdit.value));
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
    isDatabase: database.isOpen,
    isReadOnly,
    isPreviewing,
    showsShortcuts: mockup.showsShortcuts,
    closePage: mockup.closePage,
    closeDatabase: database.close,
    fitPage: () => frame.pageZoom.fit(),
    ...studio,
  });

  const activation = useWorkbenchActivation(mockup, edits, studio);

  const frame = useMockupPageFrame({
    name: mockup.name,
    editing,
    width: mockup.width,
    shown: mockup.shown,
    pages: mockup.pages,
    currentPage: mockup.framePage,
    spec,
    requested: mockup.requestedPage,
    record: mockup.record,
    query: mockup.query,
    realData: mockup.realData,
    tenant: mockup.tenant,
    navigation,
    isStoreOpen: mockup.isStoreOpen,
    isPreviewing,
    variables: previewVariables,
    scheme: studio.canvasScheme,
    openPage: mockup.openPage,
    onDrawn: activation.acknowledge,
    onPosted: activation.posted,
    onTenant: mockup.pickTenant,
    onModules: mockup.openStore,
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
    activation,
    /** The editing panels show on the current spec's page view alone: the Overview, Preview, a past version and a generated form page edit nothing. */
    canEdit,
    sections,
    shortcuts,
    frame,
    /** The CSS variables every preview of the mockup draws with, over the stylesheet's: a design system the editor has not written yet. */
    previewVariables,
    showsLeft,
    showsInspector,
    gridClass,
  };
}

/** Everything the mockup editor's top bar and modes read: the mockup's session and spec, the current mode, the project's design system and its health, and what the Pages mode edits and draws. */
export function useMockupWorkbench(options: WorkbenchOptions) {
  const route = useMockupRoutePage();
  const studio = useWorkbenchDesign(options.name, route);
  const mockup = useWorkbenchMockup(options, route, () =>
    edits.editing.settle(),
  );
  const edits = useWorkbenchEditing(options, mockup, studio);
  const canvas = useWorkbenchCanvas(mockup, edits, studio);
  const health = useDesignHealth({
    design: studio.design,
    canvasValues: studio.canvasValues,
    issues: mockup.issues,
    warnings: mockup.warnings,
    mode: studio.mode,
    canvasScheme: studio.canvasScheme,
    focusSpec: (pointer) => {
      mockup.database.close();
      canvas.frame.focusWarning({ path: pointer, message: "" });
    },
  });
  return {
    ...studio,
    ...mockup,
    ...edits,
    health,
    ...canvas,
  };
}

export type MockupWorkbench = ReturnType<typeof useMockupWorkbench>;
