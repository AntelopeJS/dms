import { computed, useTemplateRef, watch, type Ref } from "vue";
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
import {
  mockupPageRender,
  mockupRenderScope,
  mockupStoreRender,
  withRenderData,
} from "../../utils/mockupFrame";
import type { PreviewHeader } from "../../utils/previewHeader";
import { withTenantFixtures } from "../../utils/mockupTenancy";
import { followedRecord, mockupPageParams } from "../../utils/mockupLinks";
import type { PagePoint } from "../../utils/mockupPins";
import type { MockupSectionEdit } from "../../utils/mockupSections";
import type { MockupEditing } from "./useMockupEditing";
import {
  fixturesForRender,
  useFixtureBatches,
  useFixtureFailureReport,
} from "./useFixtureBatches";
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
  /** The tenant the page is drawn as in SaaS mode, which reads its fixtures as that tenant; none in single-tenant mode. */
  tenant: Readonly<Ref<string | undefined>>;
  navigation: Readonly<Ref<PreviewNavigation>>;
  /** Whether the module store is drawn in place of the page. */
  isStoreOpen: Readonly<Ref<boolean>>;
  isPreviewing: Readonly<Ref<boolean>>;
  /** Opens the page `id`, on the row `record` when a link names one. */
  openPage: (id: string, record?: string) => void;
  /** The frame drew the render last posted for what `activationScope` names: only that one, never a render the frame was handed before it. */
  onDrawn: (activation: string) => void;
  /** The preview's workspace switcher picked the tenant `id`. */
  onTenant: (id: string) => void;
  /** The preview's Modules button, or its Back entry inside a module, was picked. */
  onModules: () => void;
  onSectionEdit: (edit: MockupSectionEdit) => void;
  /** Escape was pressed in the preview, and nothing of its page took it. */
  onEscape: () => void;
}

/** The header the module store is drawn under, in the viewer's language. */
function useStoreHeader() {
  const { t } = useI18n();
  return computed<PreviewHeader>(() => ({
    title: t("dms.mockup.store_title"),
    icon: "i-ph-squares-four",
    description: t("dms.mockup.store_description"),
  }));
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
  const batches = useFixtureBatches(useAuthFetch().$authFetch);
  const reportFailure = useFixtureFailureReport();
  const sketchStates = useMockupSketchStates(() => void sync());

  const storeHeader = useStoreHeader();
  const acks = renderAcknowledgments(options.onDrawn);
  let syncing = 0;

  async function sync(): Promise<void> {
    const page = options.currentPage.value;
    if (!page) return;
    const turn = ++syncing;
    const picked = sketchStates.treeOf(page, options.realData.value);
    const tenant = options.tenant.value;
    const tree =
      tenant === undefined
        ? picked
        : withTenantFixtures(picked, options.name, tenant);
    const params = mockupPageParams(page, options.record.value);
    const read = options.isStoreOpen.value
      ? { fixtures: undefined }
      : await fixturesForRender(batches, page, tenant, reportFailure);
    if (turn !== syncing || !read) return;
    const scope = mockupRenderScope(
      page.id,
      tenant,
      options.realData.value,
      tree,
      params,
    );
    acks.posted(page.id, tenant, options.realData.value, scope);
    bridge.post(
      options.isStoreOpen.value
        ? mockupStoreRender(page, options.navigation.value, storeHeader.value)
        : withRenderData(
            mockupPageRender(
              page,
              tree,
              options.navigation.value,
              params,
              options.query.value,
            ),
            { scope, fixtures: read.fixtures },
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
      storeHeader,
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
