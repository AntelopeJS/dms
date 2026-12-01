<script setup lang="ts">
import { computed, ref } from "vue";
import { useMockupCatalog } from "../../composables/block-preview/useMockupCatalog";
import { useMockupDatabase } from "../../composables/block-preview/useMockupDatabase";
import { useMockupDocument } from "../../composables/block-preview/useMockupDocument";
import { useMockupEditing } from "../../composables/block-preview/useMockupEditing";
import { useMockupGridLayout } from "../../composables/block-preview/useMockupGridLayout";
import { useMockupLocks } from "../../composables/block-preview/useMockupLocks";
import { useMockupActivation } from "../../composables/block-preview/useMockupActivation";
import { useMockupOverview } from "../../composables/block-preview/useMockupOverview";
import { useMockupPageFrame } from "../../composables/block-preview/useMockupPageFrame";
import { useMockupPanels } from "../../composables/block-preview/useMockupPanels";
import {
  type PdfJobView,
  type PdfStartAnswer,
  useMockupPdfExport,
} from "../../composables/block-preview/useMockupPdfExport";
import { useMockupPins } from "../../composables/block-preview/useMockupPins";
import { useMockupRealData } from "../../composables/block-preview/useMockupRealData";
import { useMockupSectionWrites } from "../../composables/block-preview/useMockupSectionWrites";
import { useMockupSession } from "../../composables/block-preview/useMockupSession";
import { useMockupTenancy } from "../../composables/block-preview/useMockupTenancy";
import { useMockupToolModes } from "../../composables/block-preview/useMockupToolModes";
import { useMockupViewerHandoff } from "../../composables/block-preview/useMockupViewerHandoff";
import { useMockupViewerPages } from "../../composables/block-preview/useMockupViewerPages";
import { useMockupViewerShortcuts } from "../../composables/block-preview/useMockupViewerShortcuts";
import { saveDownload } from "../../utils/fileDownload";
import { dotGridStyle } from "../../utils/dotGrid";
import type { MockupDataMode, MockupWidth } from "../../utils/mockup";
import { mockupNavigation } from "../../utils/mockupFrame";
import { outlineRows } from "../../utils/mockupOutline";
import { activationScope, STORE_SCOPE } from "../../utils/mockupActivation";
import { captureKey, mockupCaptures } from "../../utils/mockupCaptures";
import { mockupWorkspace } from "../../utils/mockupTenancy";
import { specCategories } from "../../utils/mockupSections";
import MockupEditOverlay from "./MockupEditOverlay.vue";
import MockupEditPanel from "./MockupEditPanel.vue";
import MockupHistoryPanel from "./MockupHistoryPanel.vue";
import MockupInspector from "./MockupInspector.vue";
import MockupOverview from "./MockupOverview.vue";
import MockupPinLayer from "./MockupPinLayer.vue";
import MockupPlacementChip from "./MockupPlacementChip.vue";
import MockupPromptModal from "./MockupPromptModal.vue";
import MockupReplaceModal from "./MockupReplaceModal.vue";
import MockupSectionDeleteModal from "./MockupSectionDeleteModal.vue";
import MockupShortcutsModal from "./MockupShortcutsModal.vue";
import MockupCanvasChrome from "./MockupCanvasChrome.vue";
import MockupDatabase from "./MockupDatabase.vue";
import MockupStatusBanners from "./MockupStatusBanners.vue";
import MockupTopBar from "./MockupTopBar.vue";
import MockupZoomControls from "./MockupZoomControls.vue";

/**
 * One mockup, live. A click selects a block to edit the spec in place:
 * add, move, duplicate, remove and restyle blocks, edit pages, each edit
 * written to `spec.json` at once, with undo and redo. The Comment tool drops
 * a pin with a note for the AI on a block or on the page; pins are dragged
 * to another spot at any time, and "Resolve with AI" hands the open ones to
 * the assistant. The page is drawn by the real block preview in an iframe,
 * inside the sidebar of the mockup's pages; data wiring is never edited here,
 * but handed to the AI. A page converted from a live page reads its live
 * routes while Real data is on, which it is unless the developer turns it
 * off; any other page reads its fixtures alone. Only the open comments show
 * on the current spec. The History panel lists the versions of the spec, with
 * how many comments were pinned on each; one picked is drawn read-only in
 * place of the current spec, with the comments pinned on it, resolved or not,
 * until the viewer goes back to it or restores it. The Overview is the
 * mockup's home: it lays every page of what is on screen side by side, to
 * look at and comment on, never to edit, and shows while no page is open; it
 * stays mounted, hidden, while one is, so coming back to it boots nothing.
 * The page's own frame boots once the Overview settled and stays, drawing
 * nothing while the Overview shows; opening a page shows its capture in the
 * frame's place until the frame says it drew the page, and fades the frame in. A
 * page opened from it shows a ✕, which, as Escape once nothing else takes it,
 * goes back to the Overview where it was. A page fits the canvas's width
 * until it is zoomed, with Ctrl or ⌘ and the wheel, a pinch, or the buttons
 * beside the canvas, around the pointer, over the preview too; the canvas
 * scrolls natively, and fit goes back to the width. Preview hands every click
 * to the page, as the dashboard runs it, except the one that drops a pin once
 * the Comment tool is armed, which works in Preview as well; Escape disarms
 * the tool, then leaves Preview. Each page opened, from
 * the Overview or a link, is a new entry of the browser's history. The
 * Database button of the top bar, there while the spec has entities or a
 * connection, puts the DB explorer over the canvas, and no key but its Escape
 * reaches the page behind it. The sidebar's Modules button opens the store
 * of the installed modules. A module with tenancy, such as `saas`, puts the
 * mockup in SaaS mode, on the first tenant until another is picked. Export
 * PDF prints the mockup as `mockup_export_pdf` does.
 */
const props = defineProps<{
  name: string;
  initialWidth?: MockupWidth;
  initialData?: MockupDataMode;
  /** The tenant SaaS mode starts on, when the page's query names one. */
  initialTenant?: string;
}>();

const { t, locale } = useI18n();
const toast = useToast();
const { $authFetch } = useAuthFetch();
const config = useDmsRuntimeConfig();

const session = useMockupSession({
  name: props.name,
  baseURL: config.public.dms?.baseURL?.replace(/\/+$/, "") ?? "",
  authFetch: $authFetch,
});
const { state, isConnected, hasRequestFailed } = session;
const heldBlock = ref<string>();
const { editor, history } = useMockupDocument({
  name: props.name,
  state,
  viewer: session.viewer,
  held: heldBlock,
  onNotice: () => editing.settle(),
});
const catalog = useMockupCatalog($authFetch);
const panels = useMockupPanels();

const width = ref<MockupWidth>(props.initialWidth ?? "desktop");
const replacing = ref<string>();
const showsShortcuts = ref(false);

const spec = editor.spec;
const {
  shown,
  isReadOnly,
  title,
  pages,
  categories,
  modules,
  issues,
  warnings,
  requestedPage,
  record,
  query,
  open: openPage,
  openStore,
  isStoreOpen,
  currentPage,
  viewedPage,
  framePage,
  isOverview,
  pageIndex,
  isVirtual,
  close: closePage,
} = useMockupViewerPages({ name: props.name, state, history, spec });
const database = useMockupDatabase({ shown, openPage });
const { choice, hasRealData, realData, previewSrc } = useMockupRealData(
  currentPage,
  computed(() => (isStoreOpen.value ? undefined : framePage.value)),
  pages,
  isOverview,
  props.initialData,
);
const { tenant, pickTenant } = useMockupTenancy(
  modules,
  computed(() => shown.value?.tenants),
  props.initialTenant,
);
const presenter = useApiErrorPresenter();
const pdf = useMockupPdfExport({
  name: props.name,
  tenant,
  fetch: {
    start: (url, body) =>
      $authFetch<PdfStartAnswer>(url, { method: "POST", body }),
    status: (url) => $authFetch<PdfJobView>(url),
    download: (url, filename) =>
      saveDownload({ url, filename }, (raw, init) => $authFetch.raw(raw, init)),
  },
  onRefused: (message) =>
    toast.add({
      color: "warning",
      title: t("dms.mockup.export_pdf_failed"),
      description: message,
    }),
  onFailure: (error) =>
    presenter.presentError(error, {
      fallbackKey: "dms.mockup.export_pdf_failed",
    }),
});
const { handoff, runs, handOff, build, resolveComments } =
  useMockupViewerHandoff({
    name: props.name,
    title: () => title.value,
    spec,
    currentPage: viewedPage,
    pages,
    catalog,
    isOverview,
  });

const selection = ref<string>();
const locks = useMockupLocks({
  name: props.name,
  authFetch: $authFetch,
  viewer: session.viewer,
  presence: session.presence,
  isConnected,
  ownEdit: editor.ownEdit,
  selection,
  isPending: editor.isPending,
  spec: editor.spec,
  digest: editor.digest,
  held: heldBlock,
});
const editing = useMockupEditing({
  editor,
  catalog,
  page: viewedPage,
  pageIndex,
  openPage: (id) => (requestedPage.value = id),
  revision: computed(() => state.value?.revision),
  selection,
  isHeld: locks.isHeld,
});
const overview = useMockupOverview({
  name: props.name,
  isOpen: isOverview,
  pages,
  categories,
  dataMode: choice,
  modules,
  isReadOnly,
});
const pins = useMockupPins({
  session,
  canvases: computed(() => {
    if (isOverview.value) return overview.canvases.value;
    const page = viewedPage.value;
    if (!page) return [];
    return [
      {
        page,
        blocks: editing.rects.value,
        width: frameWidth.value,
        height: frameHeight.value,
        states: sketchStates.of(page.id),
      },
    ];
  }),
  toFrame: (client) =>
    isOverview.value ? overview.toFrame(client) : toFrame(client),
  previewed: computed(() => history.previewing.value?.annotations),
});
const { isPreviewing, mode } = useMockupToolModes({
  editing,
  pins,
  isOverview,
  post: (message) => bridge.post(message),
  focusCanvas: () => focusCanvas(),
});

const rows = computed(() =>
  spec.value
    ? outlineRows(
        spec.value,
        pageIndex.value,
        catalog.byType.value,
        locks.holders.value,
      )
    : [],
);
/** The editing panels show on the current spec's page view alone: the Overview, Preview, a past version and a generated form page edit nothing. */
const canEdit = computed(
  () =>
    !!spec.value &&
    !isReadOnly.value &&
    !isOverview.value &&
    !database.isOpen.value &&
    !isPreviewing.value &&
    !isVirtual.value,
);
const navigation = computed(() =>
  mockupNavigation({
    title: title.value,
    categories: categories.value,
    pages: pages.value,
    active: currentPage.value?.id,
    editable: canEdit.value,
    widgets: shown.value?.sidebar?.widgets,
    modules: modules.value,
    isStoreOpen: isStoreOpen.value,
    workspace: mockupWorkspace(
      shown.value?.tenants,
      tenant.value,
      shown.value?.entities,
      viewedPage.value?.id,
    ),
  }),
);
const sections = useMockupSectionWrites({
  spec,
  canEdit,
  edit: editing.edit,
});
const shortcuts = useMockupViewerShortcuts({
  editor,
  editing,
  pins,
  panels,
  history,
  overview,
  isOverview,
  isDatabase: database.isOpen,
  isReadOnly,
  isPreviewing,
  showsShortcuts,
  closePage,
  closeDatabase: database.close,
  fitPage: () => pageZoom.fit(),
});

const captures = mockupCaptures(props.name);
/** Opening a page: its capture shows until the frame says it drew the page, but only a capture of what the frame draws, the page as it is now at the desktop width, with no tenant's rows. The module store, which no page's capture shows, is opened the same way. */
const activation = useMockupActivation({
  scope: computed(() => {
    if (isStoreOpen.value) return STORE_SCOPE;
    const page = framePage.value;
    return page
      ? activationScope(page.id, tenant.value, realData.value)
      : undefined;
  }),
  capture: computed(() => {
    const page = framePage.value;
    if (!page || isStoreOpen.value || width.value !== "desktop") {
      return undefined;
    }
    if (tenant.value !== undefined) return undefined;
    const capture = captures.value.get(page.id);
    return capture?.key === captureKey(page, realData.value, locale.value)
      ? capture
      : undefined;
  }),
  isRequested: computed(() => requestedPage.value !== undefined),
  isSettled: overview.isSettled,
});

const {
  bridge,
  sketchStates,
  pageZoom,
  focusCanvas,
  frameWidth,
  frameHeight,
  scale,
  previewStyle,
  boxStyle,
  stageStyle,
  toFrame,
  onCanvasClick,
} = useMockupPageFrame({
  name: props.name,
  editing,
  width,
  shown,
  pages,
  currentPage: framePage,
  record,
  query,
  realData,
  tenant,
  navigation,
  isStoreOpen,
  isPreviewing,
  openPage,
  onDrawn: activation.acknowledge,
  onTenant: pickTenant,
  onModules: openStore,
  onSectionEdit: (edit) => sections.write(edit),
  onEscape: () =>
    shortcuts.run(new KeyboardEvent("keydown", { key: "Escape" })),
});

const { showsLeft, showsInspector, gridClass } = useMockupGridLayout({
  panels,
  canEdit,
  isHistoryOpen: history.isOpen,
});
</script>

<template>
  <div class="bg-default flex h-dvh flex-col" data-dms-mockup-viewer>
    <MockupTopBar
      v-model:width="width"
      v-model:real-data="realData"
      v-model:placing="pins.isPlacing.value"
      v-model:previewing="isPreviewing"
      :has-real-data="hasRealData"
      :title="title"
      :can-undo="editor.canUndo.value && canEdit"
      :can-redo="editor.canRedo.value && canEdit"
      :is-overview="isOverview"
      :has-database="database.isAvailable.value"
      :is-database-open="database.isOpen.value"
      :issue-count="issues.length"
      :warning-count="warnings.length"
      :is-connected="isConnected"
      :panels="panels.open.value"
      :is-history-open="history.isOpen.value"
      :is-building="runs.isRunning('build')"
      :is-exporting="pdf.isExporting.value"
      :export-progress="pdf.progress.value"
      @history="history.toggle"
      @database="database.toggle"
      @undo="shortcuts.undo"
      @redo="shortcuts.redo"
      @build="build"
      @export="pdf.run"
      @panel="panels.toggle"
      @rename="(next) => editing.edit({ kind: 'setTitle', title: next })"
      @shortcuts="showsShortcuts = true"
    />
    <MockupStatusBanners
      :has-save-failed="editor.hasFailed.value"
      :has-request-failed="hasRequestFailed"
      :history="history"
    />
    <div class="grid min-h-0 flex-1" :class="gridClass">
      <MockupEditPanel
        v-if="showsLeft && spec"
        :blocks="catalog.blocks.value"
        :has-catalog-failed="catalog.hasFailed.value"
        :rows="rows"
        :selection="editing.selection.value"
        :pages="spec.pages"
        :categories="specCategories(spec)"
        :current-page="viewedPage?.id"
        @arm="editing.armPlacing"
        @drag-start="(type) => (editing.drag.value = { kind: 'add', type })"
        @drag-end="editing.drag.value = undefined"
        @select="(pointer) => (editing.selection.value = pointer)"
        @open="(id) => (requestedPage = id)"
        @edit="editing.edit"
        @section="sections.write"
      />
      <div class="relative min-h-0 min-w-0">
        <main
          v-show="!isOverview || !pages.length"
          ref="canvas"
          tabindex="-1"
          class="bg-muted absolute inset-0 overflow-auto bg-local p-6 pe-20 outline-none"
          :style="dotGridStyle()"
          data-dms-mockup-canvas
          @click="onCanvasClick"
        >
          <div
            v-if="!pages.length"
            class="flex h-full flex-col items-center justify-center gap-2"
            data-dms-mockup-empty
          >
            <UIcon
              name="i-ph-sparkle"
              class="text-primary size-6 animate-pulse motion-reduce:animate-none"
            />
            <p class="text-muted text-sm">
              {{ state ? t("dms.mockup.writing") : t("dms.mockup.waiting") }}
            </p>
          </div>
          <div v-show="pages.length" class="mx-auto" :style="boxStyle">
            <div
              ref="stage"
              class="relative"
              :style="stageStyle"
              :data-dms-mockup-activation="activation.phase.value"
            >
              <img
                v-if="activation.image.value && currentPage"
                :src="activation.image.value.url"
                alt=""
                draggable="false"
                class="bg-default pointer-events-none absolute top-0 left-0 block max-w-none rounded-md select-none"
                :style="{ width: `${frameWidth}px` }"
                :data-dms-mockup-activation-capture="currentPage.id"
                :data-title="currentPage.title"
                :data-blocks="activation.image.value.blocks?.length ?? 0"
              />
              <iframe
                ref="preview"
                :key="previewSrc"
                class="bg-default ring-default relative block rounded-md ring-1"
                :class="
                  activation.isFrameShown.value
                    ? 'opacity-100 transition-opacity duration-150 motion-reduce:transition-none'
                    : 'pointer-events-none opacity-0'
                "
                :src="activation.isBooted.value ? previewSrc : undefined"
                :title="t('dms.mockup.frame_title')"
                :style="previewStyle"
              />
              <MockupEditOverlay
                v-if="spec && !isReadOnly && !isPreviewing && !isVirtual"
                :selected="
                  locks.blocker.value ? undefined : editing.selected.value
                "
                :can-move-up="editing.canMoveUp.value"
                :can-move-down="editing.canMoveDown.value"
                :is-dragging="!!editing.drag.value"
                :is-placing="!!editing.placing.value"
                :drop-line="editing.drop.value?.line"
                :text="editing.text.value"
                :scale="scale"
                @move-up="editing.moveBy(-1)"
                @move-down="editing.moveBy(1)"
                @duplicate="editing.duplicate"
                @remove="editing.remove"
                @drag-start="
                  editing.drag.value = editing.selection.value
                    ? {
                        kind: 'move',
                        pointer: editing.selection.value,
                        type: editing.selected.value?.label ?? '',
                      }
                    : undefined
                "
                @drag-end="editing.drag.value = undefined"
                @drag-over="editing.dragOver"
                @drag-leave="editing.drop.value = undefined"
                @drop="editing.dropAt"
                @place-hover="editing.hoverPlacing"
                @place="editing.placeAt"
                @text-commit="editing.commitText"
                @text-cancel="editing.text.value = undefined"
              />
              <MockupPinLayer
                v-if="currentPage && !isVirtual && !isOverview"
                :pins="pins"
                :page="currentPage.id"
                :scale="scale"
              />
            </div>
          </div>
        </main>
        <MockupOverview
          v-if="pages.length"
          v-show="isOverview"
          class="absolute inset-0"
          :overview="overview"
          :pins="pins"
          :pages="pages"
          :categories="categories"
          :modules="modules"
          :navigation-title="title"
          :data-mode="choice"
          @open="openPage"
        />
        <MockupZoomControls
          v-if="pages.length && !isOverview"
          class="absolute end-6 bottom-6 z-40"
          scope="page"
          :zoom="() => scale"
          :fit-label="t('dms.mockup.page_fit')"
          @step="pageZoom.step"
          @fit="pageZoom.fit"
        />
        <MockupDatabase
          v-if="database.isOpen.value"
          class="absolute inset-0 z-40"
          :database="database"
        />
        <div
          v-if="state && !isConnected"
          class="bg-muted/80 absolute inset-0 z-40 flex items-center justify-center gap-2 backdrop-blur-sm"
          role="status"
          data-dms-mockup-reconnecting
        >
          <UIcon
            name="i-ph-arrows-clockwise"
            class="text-muted size-5 animate-spin motion-reduce:animate-none"
          />
          <p class="text-muted text-sm">{{ t("dms.mockup.disconnected") }}</p>
        </div>
        <MockupCanvasChrome
          v-if="!database.isOpen.value"
          :has-open-page="!isOverview && pages.length > 0"
          :is-locked="isReadOnly"
          :pins="pins"
          :mode="mode"
          :is-unclaimed="handoff.isUnclaimed.value"
          :is-resolving="runs.isRunning('resolve-comments')"
          @close="closePage"
          @resolve="resolveComments"
        />
      </div>
      <MockupHistoryPanel
        v-if="history.isOpen.value"
        :versions="history.versions.value"
        :previewing="history.previewing.value?.seq"
        :is-loading="history.isLoading.value"
        :has-failed="history.hasFailed.value"
        @preview="history.preview"
        @current="history.backToCurrent"
        @close="history.close"
      />
      <MockupInspector
        v-else-if="showsInspector && spec"
        :spec="spec"
        :page="pageIndex"
        :selection="editing.selection.value"
        :catalog="catalog.byType.value"
        :issues="issues"
        :warnings="warnings"
        :locked-by="locks.blocker.value?.name"
        :sketch-state="
          sketchStates.of(currentPage?.id).get(editing.selection.value ?? '')
        "
        @edit="editing.edit"
        @ask-ai="handOff"
        @replace="(pointer) => (replacing = pointer)"
        @sketch-state="
          (pointer, state) =>
            currentPage && sketchStates.pick(currentPage.id, pointer, state)
        "
      />
    </div>
    <MockupPlacementChip
      v-if="editing.placing.value"
      :name="editing.placing.value.name"
    />
    <MockupPromptModal v-model:prompt="handoff.fallback.value" />
    <MockupShortcutsModal v-model:open="showsShortcuts" />
    <MockupSectionDeleteModal
      :removing="sections.removing.value"
      @cancel="sections.cancel"
      @confirm="sections.confirm"
    />
    <MockupReplaceModal
      v-model:pointer="replacing"
      :blocks="catalog.blocks.value"
      @pick="editing.replaceWith"
    />
  </div>
</template>
