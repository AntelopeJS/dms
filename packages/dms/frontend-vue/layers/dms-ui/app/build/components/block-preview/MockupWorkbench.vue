<script setup lang="ts">
import { computed, ref } from "vue";
import { useMockupCatalog } from "../../composables/block-preview/useMockupCatalog";
import { useMockupDatabase } from "../../composables/block-preview/useMockupDatabase";
import { useMockupDocument } from "../../composables/block-preview/useMockupDocument";
import { useMockupEditing } from "../../composables/block-preview/useMockupEditing";
import { useMockupGridLayout } from "../../composables/block-preview/useMockupGridLayout";
import { useMockupLocks } from "../../composables/block-preview/useMockupLocks";
import { useMockupOverview } from "../../composables/block-preview/useMockupOverview";
import { useMockupPageFrame } from "../../composables/block-preview/useMockupPageFrame";
import { useMockupPanels } from "../../composables/block-preview/useMockupPanels";
import { useMockupPins } from "../../composables/block-preview/useMockupPins";
import { useMockupRealData } from "../../composables/block-preview/useMockupRealData";
import { useMockupSectionWrites } from "../../composables/block-preview/useMockupSectionWrites";
import { useMockupSession } from "../../composables/block-preview/useMockupSession";
import { useMockupTenancy } from "../../composables/block-preview/useMockupTenancy";
import { useMockupToolModes } from "../../composables/block-preview/useMockupToolModes";
import { useMockupViewerActivation } from "../../composables/block-preview/useMockupViewerActivation";
import { useMockupViewerExport } from "../../composables/block-preview/useMockupViewerExport";
import { useMockupViewerHandoff } from "../../composables/block-preview/useMockupViewerHandoff";
import { useMockupViewerPages } from "../../composables/block-preview/useMockupViewerPages";
import { useMockupViewerShortcuts } from "../../composables/block-preview/useMockupViewerShortcuts";
import { useMockupViewerTool } from "../../composables/block-preview/useMockupViewerTool";
import { dotGridStyle } from "../../utils/dotGrid";
import type { MockupDataMode, MockupWidth } from "../../utils/mockup";
import { mockupNavigation } from "../../utils/mockupFrame";
import { mockupWorkspace } from "../../utils/mockupTenancy";
import { specCategories } from "../../utils/mockupSections";
import MockupEditOverlay from "./MockupEditOverlay.vue";
import MockupEditPanel from "./MockupEditPanel.vue";
import MockupEmptyState from "./MockupEmptyState.vue";
import MockupHistoryPanel from "./MockupHistoryPanel.vue";
import MockupInspector from "./MockupInspector.vue";
import MockupOverview from "./MockupOverview.vue";
import MockupPinLayer from "./MockupPinLayer.vue";
import MockupPlacementChip from "./MockupPlacementChip.vue";
import MockupPromptModal from "./MockupPromptModal.vue";
import MockupReconnecting from "./MockupReconnecting.vue";
import MockupReplaceModal from "./MockupReplaceModal.vue";
import MockupSectionDeleteModal from "./MockupSectionDeleteModal.vue";
import MockupShortcutsModal from "./MockupShortcutsModal.vue";
import MockupCanvasChrome from "./MockupCanvasChrome.vue";
import MockupDatabase from "./MockupDatabase.vue";
import MockupStatusBanners from "./MockupStatusBanners.vue";
import MockupTopBar from "./MockupTopBar.vue";
import MockupToolbar from "./MockupToolbar.vue";

/**
 * One mockup, live. A click selects a block to edit the spec in place:
 * add, move, duplicate, remove and restyle blocks, edit pages, each edit
 * written to `spec.json` at once, with undo and redo. The Comment tool drops
 * a pin with a note for the AI on a block or on the page; pins are dragged
 * to another spot at any time, and "Resolve with AI" hands the open ones to
 * the assistant. The page is drawn by the real block preview in an iframe,
 * inside the sidebar of the mockup's pages; data wiring is never edited here,
 * but handed to the AI. A page converted from a live page reads its live
 * routes while Real data is on, the default; any other page reads its
 * fixtures alone. Only the open comments show on the current spec. The
 * History panel lists the versions of the spec, with how many comments were
 * pinned on each; one picked is drawn read-only in place of the current
 * spec, with the comments pinned on it, until the viewer goes back to it or
 * restores it. The Overview is the mockup's home, to look at and comment on,
 * never to edit: it shows while no page is open, and stays mounted, hidden,
 * while one is, so coming back to it boots nothing. The page's own frame
 * boots once the Overview settled and stays; a page opened from the Overview
 * shows its capture until the frame drew it, and one opened from another
 * page keeps that page on screen until then (`useMockupViewerActivation`).
 * A page opened from the Overview shows a ✕, which, as Escape once nothing
 * else takes it, goes back to it; each page opened is a new entry of the
 * browser's history. A page fits the canvas's width until it is zoomed, with
 * Ctrl or ⌘ and the wheel, a pinch, or the toolbar, around the pointer; it
 * never pans sideways. The toolbar's Hand drags the page's scroll, or the
 * Overview's camera, as Space held does on the Overview, and keeps clicks from picking anything;
 * the tool stays when the canvas switches between them. Preview hands every
 * click to the page (`useMockupToolModes`). The top bar's Database switch puts the DB explorer
 * over the canvas. The sidebar's Modules button opens the module store. A
 * module with tenancy, such as `saas`, puts the mockup in SaaS mode, on the
 * first tenant until another is picked. Export PDF prints the mockup as
 * `mockup_export_pdf` does.
 */
const props = defineProps<{
  name: string;
  initialWidth?: MockupWidth;
  initialData?: MockupDataMode;
  /** The tenant SaaS mode starts on, when the page's query names one. */
  initialTenant?: string;
}>();

const { t } = useI18n();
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
  settings,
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
const database = useMockupDatabase({
  name: props.name,
  shown,
  current: state,
  openPage,
  authFetch: $authFetch,
});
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
const pdf = useMockupViewerExport(props.name, tenant);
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
  holders: locks.holders,
});
const overview = useMockupOverview({
  name: props.name,
  isOpen: isOverview,
  pages,
  categories,
  dataMode: choice,
  modules,
  isReadOnly,
  state,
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
const viewerTool = useMockupViewerTool({
  isPlacing: pins.isPlacing,
  isActive: computed(() => isOverview.value && !database.isOpen.value),
});
const { isPreviewing, mode } = useMockupToolModes({
  name: props.name,
  editing,
  pins,
  isOverview,
  post: (message) => bridge.post(message),
  focusCanvas: () => focusCanvas(),
});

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
    settings: settings.value,
    isStoreOpen: isStoreOpen.value,
    workspace: mockupWorkspace(shown.value, tenant.value, viewedPage.value?.id),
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
  chooseTool: viewerTool.choose,
  closePage,
  closeDatabase: database.close,
  fitPage: () => pageZoom.fit(),
});

const activation = useMockupViewerActivation({
  name: props.name,
  framePage,
  isStoreOpen,
  tenant,
  realData,
  width,
  document: previewSrc,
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
  focusWarning,
} = useMockupPageFrame({
  name: props.name,
  editing,
  width,
  shown,
  pages,
  currentPage: framePage,
  spec,
  requested: requestedPage,
  record,
  query,
  realData,
  tenant,
  navigation,
  isStoreOpen,
  isPreviewing,
  openPage,
  onDrawn: activation.acknowledge,
  onPosted: activation.posted,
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
      v-model:previewing="isPreviewing"
      :has-real-data="hasRealData"
      :title="title"
      :is-overview="isOverview"
      :has-database="database.isAvailable.value"
      :is-database-open="database.isOpen.value"
      :issue-count="issues.length"
      :warnings="warnings"
      :is-connected="isConnected"
      :panels="panels.open.value"
      :is-history-open="history.isOpen.value"
      :is-building="runs.isRunning('build')"
      :is-exporting="pdf.isExporting.value"
      :export-progress="pdf.progress.value"
      @history="history.toggle"
      @database="database.toggle"
      @build="build"
      @export="pdf.run"
      @panel="panels.toggle"
      @rename="(next) => editing.edit({ kind: 'setTitle', title: next })"
      @shortcuts="showsShortcuts = true"
      @warning="(database.close(), focusWarning($event))"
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
        :rows="editing.rows.value"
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
          class="bg-muted absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-x-none bg-local px-6 pt-6 pb-24 outline-none"
          :class="
            viewerTool.isHand.value &&
            (viewerTool.isDragging.value
              ? 'cursor-grabbing select-none'
              : 'cursor-grab')
          "
          :style="dotGridStyle()"
          data-dms-mockup-canvas
          @click="viewerTool.isHand.value || onCanvasClick($event)"
          @pointerdown="viewerTool.scrollDrag.down"
          @pointermove="viewerTool.scrollDrag.move"
          @pointerup="viewerTool.scrollDrag.up"
          @pointercancel="viewerTool.scrollDrag.up"
        >
          <MockupEmptyState v-if="!pages.length" :is-writing="!!state" />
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
              />
              <iframe
                ref="preview"
                :key="previewSrc"
                class="bg-default ring-default relative block rounded-md ring-1"
                :class="
                  activation.isFrameShown.value
                    ? [
                        'opacity-100 transition-opacity duration-150 motion-reduce:transition-none',
                        !activation.isFrameInteractive.value &&
                          'pointer-events-none',
                      ]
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
              <div
                v-if="viewerTool.isHand.value"
                class="absolute inset-0 z-40"
                data-dms-mockup-page-pan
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
          :settings="settings"
          :navigation-title="title"
          :data-mode="choice"
          :is-hand="viewerTool.isHand.value"
          @open="openPage"
        />
        <MockupToolbar
          v-if="pages.length && !database.isOpen.value"
          v-model:placing="pins.isPlacing.value"
          v-model:tool="viewerTool.tool.value"
          class="absolute bottom-4 left-1/2 z-40 -translate-x-1/2"
          :can-undo="editor.canUndo.value && canEdit"
          :can-redo="editor.canRedo.value && canEdit"
          :is-overview="isOverview"
          :overview="overview"
          :page="pageZoom"
          :page-scale="() => scale"
          :is-space-held="viewerTool.isSpaceHeld.value"
          @undo="shortcuts.undo"
          @redo="shortcuts.redo"
        />
        <MockupDatabase
          v-if="database.isOpen.value"
          class="absolute inset-0 z-40"
          :database="database"
        />
        <MockupReconnecting v-if="state && !isConnected" />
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
        :drawn="viewedPage"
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
