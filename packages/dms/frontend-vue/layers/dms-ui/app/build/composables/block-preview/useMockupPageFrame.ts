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
import { mockupPageRender } from "../../utils/mockupFrame";
import {
  type MockupTenancy,
  tenantOf,
  withTenantFixtures,
} from "../../utils/mockupTenancy";
import { followedRecord, mockupPageParams } from "../../utils/mockupLinks";
import type { PagePoint } from "../../utils/mockupPins";
import type { MockupSectionEdit } from "../../utils/mockupSections";
import type { MockupEditing } from "./useMockupEditing";
import { useMockupFrameSize } from "./useMockupFrameSize";
import { useMockupPageZoom } from "./useMockupPageZoom";
import type { ClientPoint } from "./useMockupPins";
import { useMockupSketchStates } from "./useMockupSketchStates";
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
  /** The row the page shows. */
  record: Readonly<Ref<string | undefined>>;
  /** The query of the page, as its URL gives it. */
  query: Readonly<Ref<Record<string, string> | undefined>>;
  realData: Readonly<Ref<boolean>>;
  /** How the mockup is seen: in SaaS mode the page reads its fixtures as the active tenant. */
  tenancy: Readonly<Ref<MockupTenancy>>;
  navigation: Readonly<Ref<PreviewNavigation>>;
  isPreviewing: Readonly<Ref<boolean>>;
  /** Opens the page `id`, on the row `record` when a link names one. */
  openPage: (id: string, record?: string) => void;
  /** The preview's workspace switcher picked the tenant `id`. */
  onTenant: (id: string) => void;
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
  const { editing } = options;
  const previewElement = useTemplateRef<HTMLIFrameElement>("preview");
  const canvasElement = useTemplateRef<HTMLElement>("canvas");
  const stageElement = useTemplateRef<HTMLElement>("stage");
  const sketchStates = useMockupSketchStates(sync);

  function sync(): void {
    const page = options.currentPage.value;
    if (!page) return;
    const tree = sketchStates.treeOf(page, options.realData.value);
    const tenant = tenantOf(options.tenancy.value);
    bridge.post(
      mockupPageRender(
        page,
        tenant === undefined
          ? tree
          : withTenantFixtures(tree, options.name, tenant),
        options.navigation.value,
        mockupPageParams(page, options.record.value),
        options.query.value,
      ),
    );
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
    onReady: sync,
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
      options.tenancy,
      options.navigation,
      options.record,
      options.query,
    ],
    sync,
  );
  watch(size.fillHeight, (height) =>
    bridge.post(previewMinHeightMessage(height)),
  );
  watch(
    () => options.currentPage.value?.id,
    () => {
      if (options.isPreviewing.value) editing.setLayout([]);
    },
  );

  return {
    bridge,
    sketchStates,
    pageZoom,
    focusCanvas,
    /** Deselects the block on a click on the canvas itself, around the page, and leaves a click on anything drawn in it to that. */
    onCanvasClick(event: MouseEvent): void {
      if (event.target === event.currentTarget) deselect();
    },
    ...size,
    /** The page in view, and the point of its frame's document, under a point of the screen. */
    toFrame(client: ClientPoint): PagePoint | undefined {
      const stage = stageElement.value?.getBoundingClientRect();
      const page = options.currentPage.value?.id;
      if (!stage || page === undefined) return undefined;
      return {
        page,
        point: {
          x: (client.x - stage.left) / size.scale.value,
          y: (client.y - stage.top) / size.scale.value,
        },
      };
    },
  };
}
