import { watchDebounced } from "@vueuse/core";
import { computed, nextTick, onMounted, ref, shallowRef, watch } from "vue";
import type { PreviewVariables } from "../../utils/blockPreviewMessages";
import type { DesignScheme, DesignValues } from "../../utils/designSystem";
import type { MockupDataMode, MockupWidth } from "../../utils/mockup";
import { mockupNavigation } from "../../utils/mockupFrame";
import { outlineRows } from "../../utils/mockupOutline";
import {
  schemeDeclarations,
  selfContained,
} from "../../utils/schemeDeclarations";
import { currentSketchScheme } from "../../utils/sketch";
import { useDesignStart } from "./useDesignStart";
import { useDesignHealth } from "./useDesignHealth";
import { useDesignSystem } from "./useDesignSystem";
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
import { type MockupRoutePage, useMockupRoutePage } from "./useMockupRoutePage";
import { useMockupSectionWrites } from "./useMockupSectionWrites";
import { useMockupSession } from "./useMockupSession";
import { useMockupToolModes } from "./useMockupToolModes";
import { useMockupViewerHandoff } from "./useMockupViewerHandoff";
import { useComponentsCanvas } from "./useComponentsCanvas";
import { useMockupViewerPages } from "./useMockupViewerPages";
import { useMockupViewerShortcuts } from "./useMockupViewerShortcuts";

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
    converting,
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

/** The editor's mode, light or dark for its canvas alone, the project's design system, which every mode reads, and its start screen. */
function useWorkbenchDesign(name: string, route: MockupRoutePage) {
  const { $authFetch } = useAuthFetch();
  const appConfig = useDmsAppConfig();
  const design = useDesignSystem({
    authFetch: $authFetch,
    logoUrl: (scheme) => appConfig.branding?.logo?.default[scheme],
  });
  const canvasScheme = ref<DesignScheme>("light");
  const declarations = shallowRef<DesignValues>({ light: {}, dark: {} });
  const scanStylesheets = () =>
    (declarations.value = schemeDeclarations(globalThis.document.styleSheets));
  onMounted(() => {
    canvasScheme.value = currentSketchScheme();
    scanStylesheets();
    design.load().catch(() => undefined);
  });
  const { mode, component } = route;
  const components = useComponentsCanvas({ name, mode, component });
  const designStart = useDesignStart(design, $authFetch);
  return { mode, canvasScheme, design, components, designStart };
  watch(design.snapshot, () => nextTick(scanStylesheets));
  const canvasValues = computed(
    () =>
      design.shown.value &&
      selfContained(declarations.value, design.shown.value),
  );
  return { mode: ref<MockupMode>("pages"), canvasScheme, design, canvasValues };
}

type WorkbenchDesign = ReturnType<typeof useWorkbenchDesign>;

function useWorkbenchEditing(
  options: WorkbenchOptions,
  mockup: WorkbenchMockup,
  { design, canvasScheme }: WorkbenchDesign,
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
    drawing: computed(() =>
      history.previewing.value ? undefined : state.value?.firstPageDrawing,
    ),
    variables: previewVariables,
    scheme: canvasScheme,
  });
  return { locks, editing, overview, previewVariables };
}

type WorkbenchEditing = ReturnType<typeof useWorkbenchEditing>;

function useWorkbenchCanvas(
  mockup: WorkbenchMockup,
  { locks, editing, overview, previewVariables }: WorkbenchEditing,
  studio: WorkbenchDesign,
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
    ...studio,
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
    variables: previewVariables,
    scheme: studio.canvasScheme,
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
  const health = useDesignHealth({
    design: studio.design,
    canvasValues: studio.canvasValues,
    issues: mockup.issues,
    warnings: mockup.warnings,
    mode: studio.mode,
    canvasScheme: studio.canvasScheme,
    spec: mockup.spec,
    requestedPage: mockup.requestedPage,
    openPage: mockup.openPage,
    selection: edits.editing.selection,
  });
  return {
    ...studio,
    ...mockup,
    ...edits,
    health,
    ...useWorkbenchCanvas(mockup, edits, studio),
  };
}

export type MockupWorkbench = ReturnType<typeof useMockupWorkbench>;
