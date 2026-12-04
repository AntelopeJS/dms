import { useTemplateRef, watch, type Ref } from "vue";
import {
  previewInspectMessage,
  previewMinHeightMessage,
  type PreviewNavigation,
} from "../../utils/blockPreviewMessages";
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
import { currentSketchScheme } from "../../utils/sketch";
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
  /** Whether the Hand is on, which a click on the canvas leaves alone: it drags the view. */
  isHand: Readonly<Ref<boolean>>;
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

/**
 * The page view's frame: the preview iframe of the template's `preview`
 * element, drawn at the size the canvas and the zoom give it, which the page
 * is posted to whenever what it draws changes, and what the frame reports
 * back, a block picked, a link followed, the sections of its sidebar edited,
 * a zoom turned over it. The sketch states picked in the inspector are drawn
 * through it too, so a pick redraws. While Preview is on the frame reports no
 * block layout, so the layout of the page left behind is dropped when the
 * page changes.
 */
export function useMockupPageFrame(options: PageFrameOptions) {
  const { editing, isHand } = options;
  const previewElement = useTemplateRef<HTMLIFrameElement>("preview");
  const canvasElement = useTemplateRef<HTMLElement>("canvas");
  const stageElement = useTemplateRef<HTMLElement>("stage");
  const sketchStates = useMockupSketchStates(() => void sync());
  const frames = useMockupFrameRender(options, sketchStates);
  const acks = renderAcknowledgments(options.onDrawn);
  let syncing = 0;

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

  function focusCanvas(): void {
    canvasElement.value?.focus({ preventScroll: true });
  }

  function deselect(): void {
    editing.selection.value = undefined;
    focusCanvas();
  }

  const bridge = usePreviewFrame({
    frame: previewElement,
    onReady: () => void sync(),
    onDrawn: acks.drawn,
    onSelect: (layoutPath) => {
      editing.selectPath(layoutPath);
      focusCanvas();
    },
    onSelectPage: deselect,
    onLayout: (blocks) => editing.setLayout(blocks),
    onText: (message) => editing.openText(message),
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
    canvas: canvasElement,
    width: options.width,
    reportedHeight: bridge.height,
  });
  const pageZoom = useMockupPageZoom({
    canvas: canvasElement,
    stage: stageElement,
    zoom: size.zoom,
    scale: size.scale,
    fitScale: size.fitScale,
  });

  watch(
    [
      options.shown,
      () => options.currentPage.value?.id,
      options.realData,
      options.tenant,
      options.navigation,
      options.isStoreOpen,
      frames.storeHeader,
      options.record,
      options.query,
      currentSketchScheme,
    ],
    sync,
  );
  watch(size.fillHeight, (height) =>
    bridge.post(previewMinHeightMessage(height)),
  );
  watch(
    () => options.currentPage.value?.id,
    () => {
      editing.setLayout([]);
    },
  );

  const focusWarning = useMockupWarningFocus({
    spec: options.spec,
    pages: options.pages,
    requested: options.requested,
    openPage: (id) => options.openPage(id),
    editing,
    canvas: canvasElement,
    stage: stageElement,
    scale: size.scale,
  });

  return {
    bridge,
    sketchStates,
    pageZoom,
    focusCanvas,
    /** Opens the page a warning is about, selects its block and scrolls the canvas to it. */
    focusWarning,
    /** Deselects the block on a click on the canvas itself, around the page, and leaves a click on anything drawn in it to that, and every click to the Hand. */
    onCanvasClick(event: MouseEvent): void {
      if (!isHand.value && event.target === event.currentTarget) deselect();
    },
    ...size,
    /** The page in view, and the point of its frame's document, under a point of the screen. */
    toFrame: (client: ClientPoint): PagePoint | undefined =>
      framePoint(
        stageElement.value,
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
