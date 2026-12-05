import { shallowRef, watch, type Ref, type WatchSource } from "vue";
import { type CanvasAtom, reportedCanvasAtom } from "../../utils/canvasAtoms";
import type { PreviewAtom } from "../../utils/previewAtom";
import {
  previewInspectMessage,
  previewMinHeightMessage,
  previewVariablesMessage,
  type PreviewNavigation,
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
import { useMockupFrameRender } from "./useMockupFrameRender";
import { useMockupFrameSize } from "./useMockupFrameSize";
import { useMockupPageZoom } from "./useMockupPageZoom";
import type { ClientPoint } from "./useMockupPins";
import { useMockupSketchStates } from "./useMockupSketchStates";
import { useMockupWarningFocus } from "./useMockupWarningFocus";
import { usePreviewFrame } from "./usePreviewFrame";

interface PageFrameOptions {
  /** The mockup's folder name, which its fixture routes are under. */
  name: string;
  editing: MockupEditing;
  width: Readonly<Ref<MockupWidth>>;
  /** The state the canvas draws. */
  shown: Readonly<Ref<MockupState | undefined>>;
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  currentPage: Readonly<Ref<MockupPageState | undefined>>;
  /** The spec as edited, whose pointers the warnings name. */
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  /** The id of the page the viewer was asked to open; none on the Overview. */
  requested: Readonly<Ref<string | undefined>>;
  /** The row the page shows. */
  record: Readonly<Ref<string | undefined>>;
  /** The query of the page, as its URL gives it. */
  query: Readonly<Ref<Record<string, string> | undefined>>;
  realData: Readonly<Ref<boolean>>;
  /** The tenant the page is drawn as in SaaS mode, which reads its fixtures as that tenant; none in single-tenant mode. */
  tenant: Readonly<Ref<string | undefined>>;
  navigation: Readonly<Ref<PreviewNavigation>>;
  /** Whether the module store is drawn in place of the page. */
  isStoreOpen: Readonly<Ref<boolean>>;
  isPreviewing: Readonly<Ref<boolean>>;
  /** The CSS variables the page is drawn with, over the stylesheet's. */
  variables: Readonly<Ref<PreviewVariables>>;
  /** Light or dark, the canvas's scheme, for a page that names none. */
  scheme: Readonly<Ref<PreviewTheme>>;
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
      options.realData,
      options.tenant,
      options.navigation,
      options.isStoreOpen,
      storeHeader,
      options.record,
      options.query,
      options.scheme,
    ],
    sync,
  );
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
 * page is not drawn again.
 */
export function useMockupPageFrame(options: PageFrameOptions) {
  const elements = {
    preview: shallowRef<HTMLIFrameElement | null>(null),
    canvas: shallowRef<HTMLElement | null>(null),
    stage: shallowRef<HTMLElement | null>(null),
  };
  const sketchStates = useMockupSketchStates(() => void sync());
  const frames = useMockupFrameRender(options, sketchStates);
  const acks = renderAcknowledgments(options.onDrawn);
  let syncing = 0;
  const picked = usePickedAtom(options.editing);

  async function sync(): Promise<void> {
    const page = options.currentPage.value;
    if (!page) return;
    const turn = ++syncing;
    const render = await frames.renderOf(page);
    if (turn !== syncing || !render) return;
    acks.posted(render.activation, render.scope);
    bridge.post(render.message);
    if (bridge.isReady.value) options.onPosted(render.activation);
    bridge.post(previewInspectMessage(!options.isPreviewing.value));
    bridge.post(previewMinHeightMessage(size.fillHeight.value));
  }

  function startDrawing(): Promise<void> {
    bridge.post(previewVariablesMessage(options.variables.value));
    return sync();
  }

  function focusCanvas(): void {
    elements.canvas.value?.focus({ preventScroll: true });
  }

  function deselect(): void {
    options.editing.selection.value = undefined;
    focusCanvas();
  }

  const bridge = usePreviewFrame({
    frame: elements.preview,
    onReady: () => void startDrawing(),
    onDrawn: acks.drawn,
    onSelect: (layoutPath, reported) => {
      options.editing.selectPath(layoutPath);
      picked.record(reported);
      focusCanvas();
    },
    onSelectPage: deselect,
    onLayout: (blocks) => options.editing.setLayout(blocks),
    onText: (message) => options.editing.openText(message),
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
    onSectionEdit: options.onSectionEdit,
    onZoom: (message) => pageZoom.zoomFromFrame(message),
  });
  const size = useMockupFrameSize({
    canvas: elements.canvas,
    width: options.width,
    reportedHeight: bridge.height,
  });
  const pageZoom = useMockupPageZoom({
    canvas: elements.canvas,
    stage: elements.stage,
    zoom: size.zoom,
    scale: size.scale,
    fitScale: size.fitScale,
  });

  watchDrawnInputs(options, frames.storeHeader, sync);
  watch(options.variables, (variables) =>
    bridge.post(previewVariablesMessage(variables)),
  );
  watch(size.fillHeight, (height) =>
    bridge.post(previewMinHeightMessage(height)),
  );
  watch(
    () => options.currentPage.value?.id,
    () => options.editing.setLayout([]),
  );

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
    focusCanvas,
    /** The atom of the canvas the last click landed on in the selected block, until another block is selected. */
    picked: picked.atom,
    /** Opens the page a warning is about, selects its block and scrolls the canvas to it. */
    focusWarning,
    /** Deselects the block on a click on the canvas itself, around the page, and leaves a click on anything drawn in it to that. */
    onCanvasClick: (event: MouseEvent): void => {
      if (event.target === event.currentTarget) deselect();
    },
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
