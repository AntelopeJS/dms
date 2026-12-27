import {
  computed,
  nextTick,
  shallowRef,
  watch,
  type Ref,
  type ShallowRef,
  type WatchSource,
} from "vue";
import { useCanvasInput } from "../../../components/flow-canvas/useCanvasInput";
import { detach } from "../detach";
import { useFrozenToast } from "./useFrozenNotice";
import type { CanvasTool } from "../../../components/flow-canvas/useCanvasTool";
import { type CanvasAtom, reportedCanvasAtom } from "../../utils/canvasAtoms";
import type { PreviewAtom } from "../../utils/previewAtom";
import {
  previewHeaderSelectedMessage,
  previewInspectMessage,
  previewMeasureMessage,
  previewMinHeightMessage,
  previewVariablesMessage,
  type PreviewNavigation,
  type PreviewInboundMessage,
  type PreviewOpenMessage,
  type PreviewVariables,
} from "../../utils/blockPreviewMessages";
import type { PreviewTheme } from "../../utils/blockPreview";
import type {
  MockupPageState,
  MockupState,
  MockupWidth,
} from "../../utils/mockup";
import { renderAcknowledgments } from "../../utils/mockupActivation";
import { followedRecord } from "../../utils/mockupLinks";
import type { PagePoint } from "../../utils/mockupPins";
import type { MockupSectionEdit } from "../../utils/mockupSections";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import type { MockupEditing } from "./useMockupEditing";
import { pageCamera as cameraOfPage } from "./mockupCanvasCameras";
import { useMockupFrameRender } from "./useMockupFrameRender";
import { useMockupFrameSize } from "./useMockupFrameSize";
import { useMockupPageZoom } from "./useMockupPageZoom";
import type { ClientPoint } from "./useMockupPins";
import {
  useMockupSketchStates,
  type MockupSketchStatesChoice,
} from "./useMockupSketchStates";
import { useMockupWarningFocus } from "./useMockupWarningFocus";
import { usePreviewFrame } from "./usePreviewFrame";

interface PageFrameOptions {
  /** The mockup's folder name, which its fixture routes are under. */
  name: string;
  editing: MockupEditing;
  /** The viewer's tool, whose Hand drags the canvas. */
  tool: CanvasTool;
  width: Readonly<Ref<MockupWidth>>;
  /** The state the canvas draws. */
  shown: Readonly<Ref<MockupState | undefined>>;
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  currentPage: Readonly<Ref<MockupPageState | undefined>>;
  /** The spec as edited, whose pointers the warnings name. */
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  /** Whether an edit of the spec is not written yet, so the pages still draw the spec before it. */
  isEditPending: Readonly<Ref<boolean>>;
  /** The id of the page the viewer was asked to open; none on the Overview. */
  requested: Readonly<Ref<string | undefined>>;
  /** The row the page shows. */
  record: Readonly<Ref<string | undefined>>;
  /** The query of the page, as its URL gives it. */
  query: Readonly<Ref<Record<string, string> | undefined>>;
  /** The tenant the page is drawn as in SaaS mode, which reads its fixtures as that tenant; none in single-tenant mode. */
  tenant: Readonly<Ref<string | undefined>>;
  navigation: Readonly<Ref<PreviewNavigation>>;
  /** Whether the module store is drawn in place of the page. */
  isStoreOpen: Readonly<Ref<boolean>>;
  isPreviewing: Readonly<Ref<boolean>>;
  /** A side panel's edge is being dragged: the frame keeps its height until the drag ends. */
  isResizing: Readonly<Ref<boolean>>;
  /** The CSS variables the page is drawn with, over the stylesheet's. */
  variables: Readonly<Ref<PreviewVariables>>;
  /** Whether the mockup's design system was read, or failed to be: the page is drawn only then, never first in the platform's design. */
  isDesignRead: Readonly<Ref<boolean>>;
  /** Light or dark, the canvas's scheme, for a page that names none. */
  scheme: Readonly<Ref<PreviewTheme>>;
  /** The only color mode of the mockup's design system, which every page is drawn in; undefined while it supports both. */
  fixedScheme: Readonly<Ref<PreviewTheme | undefined>>;
  /** Opens the page `id`, on the row `record` when a link names one. */
  openPage: (id: string, record?: string) => void;
  /** The frame drew the render last posted for what `activationScope` names: only that one, never a render the frame was handed before it. */
  onDrawn: (activation: string) => void;
  /** The frame, ready, was handed the render of what `activationScope` names. */
  onPosted: (activation: string) => void;
  /** The preview's workspace switcher picked the tenant `id`. */
  onTenant: (id: string) => void;
  /** The preview's Modules button, or its Back entry inside a module, was picked. */
  onModules: () => void;
  onSectionEdit: (edit: MockupSectionEdit) => void;
  /** Escape was pressed in the preview, and nothing of its page took it. */
  onEscape: () => void;
}

/** The atom of the canvas the last click landed on in the selected block, until another block is selected. */
function usePickedAtom(editing: MockupEditing) {
  const atom = shallowRef<{ pointer: string; atom: CanvasAtom }>();
  watch(editing.selection, (pointer) => {
    if (atom.value && pointer !== atom.value.pointer) atom.value = undefined;
  });
  return {
    atom,
    record: (reported: PreviewAtom | undefined): void => {
      const pointer = editing.selection.value;
      const canvas = reported && reportedCanvasAtom(reported);
      atom.value = pointer && canvas ? { pointer, atom: canvas } : undefined;
    },
  };
}

/** Draws the page again whenever what it draws from changes, the CSS variables aside, which are posted alone. */
function watchDrawnInputs(
  options: PageFrameOptions,
  storeHeader: WatchSource,
  sync: () => Promise<void>,
): void {
  watch(
    [
      options.shown,
      () => options.currentPage.value?.id,
      options.tenant,
      options.navigation,
      options.isStoreOpen,
      storeHeader,
      options.record,
      options.query,
      options.scheme,
      options.fixedScheme,
      options.isDesignRead,
    ],
    sync,
  );
}

/** Moves the sketch states picked along with their sketches when the spec changes. */
function followSpec(
  { spec, isEditPending }: PageFrameOptions,
  sketchStates: MockupSketchStatesChoice,
): void {
  watch(spec, (next, previous) => {
    if (next && previous)
      sketchStates.follow(previous, next, !isEditPending.value);
  });
}

/** Opens the block double-clicked on the page, and has the page measure itself once the inspector that came into view is drawn, when a text waits for that layout. */
function openBlock(
  editing: MockupEditing,
  message: PreviewOpenMessage,
  post: (message: PreviewInboundMessage) => void,
): void {
  if (!editing.openBlock(message)) return;
  detach(nextTick(() => post(previewMeasureMessage())));
}

/** Deselects the block, or the page header, on a click on the canvas itself, around the page, and leaves a click on anything drawn in it to that, and every click to the Hand. */
function canvasClickHandler(
  tool: CanvasTool,
  deselect: () => void,
): (event: MouseEvent) => void {
  return (event) => {
    if (event.target !== event.currentTarget || tool.isHand.value) return;
    deselect();
  };
}

/** What a click on the page, or on the canvas around it, selects, each handing the focus back to the canvas. */
function pageSelecting(
  editing: MockupEditing,
  canvas: Readonly<ShallowRef<HTMLElement | null>>,
) {
  function focusCanvas(): void {
    canvas.value?.focus({ preventScroll: true });
  }
  return {
    focusCanvas,
    deselect: (): void => {
      editing.selection.value = undefined;
      focusCanvas();
    },
    selectHeader: (): void => {
      editing.selectPage();
      focusCanvas();
    },
  };
}

/** Tells the preview whether the page header is selected, so it keeps it outlined. */
function postHeaderSelected(
  editing: MockupEditing,
  post: (message: PreviewInboundMessage) => void,
): void {
  post(previewHeaderSelectedMessage(editing.pageSelected.value));
}

/**
 * The page view's frame: the preview iframe the page view binds as its
 * `preview` element, drawn at the size the canvas and the zoom give it, which
 * the page is posted to whenever what it draws changes, and what the frame
 * reports back, a block picked, a link followed, the sections of its sidebar
 * edited, a zoom turned over it. The sketch states picked in the inspector are
 * drawn through it too, so a pick redraws. While Preview is on the frame
 * reports no block layout, so the layout of the page left behind is dropped
 * when the page changes. A change of the CSS variables is posted alone: the
 * page is not drawn again. The canvas it scrolls in takes the shared input
 * handler, without keys, and its camera is the page's zoom with a scroll for a
 * pan.
 */
export function useMockupPageFrame(options: PageFrameOptions) {
  const elements = {
    preview: shallowRef<HTMLIFrameElement | null>(null),
    canvas: shallowRef<HTMLElement | null>(null),
    stage: shallowRef<HTMLElement | null>(null),
  };
  const sketchStates = useMockupSketchStates(() => detach(sync()));
  const frames = useMockupFrameRender(options, sketchStates);
  const acks = renderAcknowledgments(options.onDrawn);
  let syncing = 0;
  const picked = usePickedAtom(options.editing);

  async function sync(): Promise<void> {
    const page = options.currentPage.value;
    if (!page || !options.isDesignRead.value) return;
    const turn = ++syncing;
    const render = await frames.renderOf(page);
    if (turn !== syncing || !render) return;
    acks.posted(render.activation, render.scope);
    bridge.post(render.message);
    if (bridge.isReady.value) options.onPosted(render.activation);
    bridge.post(previewInspectMessage(!options.isPreviewing.value));
    postHeaderSelected(options.editing, bridge.post);
    bridge.post(previewMinHeightMessage(size.fillHeight.value));
  }

  function startDrawing(): Promise<void> {
    bridge.post(previewVariablesMessage(options.variables.value));
    return sync();
  }

  const { focusCanvas, deselect, selectHeader } = pageSelecting(
    options.editing,
    elements.canvas,
  );

  const bridge = usePreviewFrame({
    frame: elements.preview,
    onReady: () => detach(startDrawing()),
    onDrawn: acks.drawn,
    onSelect: (layoutPath, reported, item) => {
      if (options.editing.selectPath(layoutPath, item)) picked.record(reported);
      focusCanvas();
    },
    onSelectHeader: selectHeader,
    onSelectPage: deselect,
    onLayout: (blocks, _renderId, items) =>
      options.editing.setLayout(blocks, items),
    onOpen: (message) => openBlock(options.editing, message, bridge.post),
    onNavigate: (id, linked) =>
      options.openPage(
        id,
        linked ??
          followedRecord(
            options.pages.value.find((page) => page.id === id),
            options.currentPage.value,
            options.record.value,
          ),
      ),
    onTenant: options.onTenant,
    onModules: options.onModules,
    onEscape: options.onEscape,
    onFrozen: useFrozenToast(),
    onSectionEdit: options.onSectionEdit,
    onZoom: (message) => pageZoom.zoomFromFrame(message),
  });
  const size = useMockupFrameSize({
    canvas: elements.canvas,
    width: options.width,
    reportedHeight: bridge.height,
    isHeld: options.isResizing,
  });
  const { pageZoom, pageCamera, canvasBindings } = usePageCanvas(
    { canvas: elements.canvas, stage: elements.stage },
    options.tool,
    size,
  );

  watchDrawnInputs(options, frames.storeHeader, sync);
  watch(options.variables, (variables) =>
    bridge.post(previewVariablesMessage(variables)),
  );
  watch(size.fillHeight, (height) =>
    bridge.post(previewMinHeightMessage(height)),
  );
  watch(options.editing.pageSelected, () =>
    postHeaderSelected(options.editing, bridge.post),
  );
  watch(
    () => options.currentPage.value?.id,
    () => options.editing.setLayout([]),
  );
  followSpec(options, sketchStates);

  const focusWarning = useMockupWarningFocus({
    spec: options.spec,
    pages: options.pages,
    requested: options.requested,
    openPage: (id) => options.openPage(id),
    editing: options.editing,
    canvas: elements.canvas,
    stage: elements.stage,
    scale: size.scale,
  });

  return {
    /** The page view's iframe, its canvas, and the stage the iframe is scaled in. */
    elements,
    bridge,
    sketchStates,
    pageZoom,
    pageCamera,
    canvasBindings,
    focusCanvas,
    /** The atom of the canvas the last click landed on in the selected block, until another block is selected. */
    picked: picked.atom,
    /** Opens the page a warning is about, selects its block and scrolls the canvas to it. */
    focusWarning,
    /** Deselects the block, or the page header, on a click on the canvas itself, around the page, and leaves a click on anything drawn in it to that, and every click to the Hand. */
    onCanvasClick: canvasClickHandler(options.tool, deselect),
    ...size,
    /** The page in view, and the point of its frame's document, under a point of the screen. */
    toFrame: (client: ClientPoint): PagePoint | undefined =>
      framePoint(
        elements.stage.value,
        options.currentPage.value?.id,
        size.scale.value,
        client,
      ),
  };
}

/**
 * The page canvas's zoom and camera, with the shared input handler on it, and
 * the bindings the canvas takes: the cursor the Hand gives it, and the dots
 * behind the page.
 */
function usePageCanvas(
  elements: {
    canvas: Readonly<ShallowRef<HTMLElement | null>>;
    stage: Readonly<ShallowRef<HTMLElement | null>>;
  },
  tool: CanvasTool,
  size: ReturnType<typeof useMockupFrameSize>,
) {
  const pageZoom = useMockupPageZoom({
    ...elements,
    zoom: size.zoom,
    scale: size.scale,
    fitScale: size.fitScale,
    wholePageScale: size.wholePageScale,
  });
  const pageCamera = cameraOfPage(pageZoom, size.scale, elements.canvas);
  const input = useCanvasInput({
    target: elements.canvas,
    camera: pageCamera,
    tool,
    hasKeys: false,
  });
  const canvasBindings = computed(() => ({
    class: tool.isHand.value
      ? input.isPanning.value
        ? "cursor-grabbing select-none"
        : "cursor-grab"
      : undefined,
    style: size.dotStyle.value,
  }));
  return { pageZoom, pageCamera, canvasBindings };
}

/** The page in view, and the point of its frame's document, under the point `client` of the screen, when the frame is drawn in `stage` at `scale`. */
function framePoint(
  stage: HTMLElement | null,
  page: string | undefined,
  scale: number,
  client: ClientPoint,
): PagePoint | undefined {
  const box = stage?.getBoundingClientRect();
  if (!box || page === undefined) return undefined;
  return {
    page,
    point: {
      x: (client.x - box.left) / scale,
      y: (client.y - box.top) / scale,
    },
  };
}
