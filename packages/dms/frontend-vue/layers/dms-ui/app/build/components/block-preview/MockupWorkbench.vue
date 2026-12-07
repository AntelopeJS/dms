<script setup lang="ts">
import { computed, ref } from "vue";
import { useAssistantActions } from "../../composables/block-preview/useAssistantActions";
import { useCopyFeedback } from "../../composables/clipboard/useCopyFeedback";
import { useMockupCatalog } from "../../composables/block-preview/useMockupCatalog";
import { useMockupDatabase } from "../../composables/block-preview/useMockupDatabase";
import { useMockupDocument } from "../../composables/block-preview/useMockupDocument";
import { useMockupEditing } from "../../composables/block-preview/useMockupEditing";
import { useMockupGridLayout } from "../../composables/block-preview/useMockupGridLayout";
import { useMockupLocks } from "../../composables/block-preview/useMockupLocks";
import { useMockupOverview } from "../../composables/block-preview/useMockupOverview";
import { useMockupPageFrame } from "../../composables/block-preview/useMockupPageFrame";
import { useMockupPanelReveal } from "../../composables/block-preview/useMockupPanelReveal";
import { useMockupPanels } from "../../composables/block-preview/useMockupPanels";
import { useMockupPins } from "../../composables/block-preview/useMockupPins";
import { useMockupPreviewSrc } from "../../composables/block-preview/useMockupPreviewSrc";
import { useMockupNavigation } from "../../composables/block-preview/useMockupNavigation";
import { useMockupOwnAgent } from "../../composables/block-preview/useMockupOwnAgent";
import { useMockupSectionWrites } from "../../composables/block-preview/useMockupSectionWrites";
import { useMockupSession } from "../../composables/block-preview/useMockupSession";
import { useMockupSidebars } from "../../composables/block-preview/useMockupSidebars";
import { useMockupSyncFromBuild } from "../../composables/block-preview/useMockupSyncFromBuild";
import { useMockupTenancy } from "../../composables/block-preview/useMockupTenancy";
import { useMockupToolModes } from "../../composables/block-preview/useMockupToolModes";
import { useMockupViewerActivation } from "../../composables/block-preview/useMockupViewerActivation";
import { useMockupViewerExport } from "../../composables/block-preview/useMockupViewerExport";
import { useMockupViewerHandoff } from "../../composables/block-preview/useMockupViewerHandoff";
import { useMockupViewerPages } from "../../composables/block-preview/useMockupViewerPages";
import { useMockupViewerShortcuts } from "../../composables/block-preview/useMockupViewerShortcuts";
import { useMockupViewerTool } from "../../composables/block-preview/useMockupViewerTool";
import {
  SIDE_PANEL_ROOM_CLASS,
  useSidePanelHeaderRef,
} from "../../composables/layout/sidePanelState";
import { ownAgentPrompts } from "../../mockups/ownAgent";
import type { MockupWidth } from "../../utils/mockup";
import { specCategories } from "../../utils/mockupSections";
import MockupEditLayer from "./MockupEditLayer.vue";
import MockupEditPanel from "./MockupEditPanel.vue";
import MockupEmptyState from "./MockupEmptyState.vue";
import MockupHistoryPanel from "./MockupHistoryPanel.vue";
import MockupInspector from "./MockupInspector.vue";
import MockupOwnAgent from "./MockupOwnAgent.vue";
import MockupOverview from "./MockupOverview.vue";
import MockupPinLayer from "./MockupPinLayer.vue";
import MockupReconnecting from "./MockupReconnecting.vue";
import MockupCanvasChrome from "./MockupCanvasChrome.vue";
import MockupDatabase from "./MockupDatabase.vue";
import MockupStatusBanners from "./MockupStatusBanners.vue";
import MockupTopBar from "./MockupTopBar.vue";
import MockupToolbar from "./MockupToolbar.vue";
import MockupViewerDialogs from "./MockupViewerDialogs.vue";

/**
 * One mockup, live. A click selects a block to edit the spec in place:
 * add, move, duplicate, remove and restyle blocks, edit pages, each edit
 * written to `spec.json` at once, with undo and redo. The Comment tool drops
 * a pin with a note for the AI on a block or on the page; pins are dragged
 * to another spot at any time, and "Resolve with AI" hands the open ones to
 * the assistant. The page is drawn by the real block preview in an iframe,
 * inside the sidebar of the mockup's pages; data wiring is never edited here,
 * but handed to the AI. A page, a converted one included, reads its
 * fixtures alone. Only the open comments show on the spec. The
 * History panel lists the versions of the spec, with how many comments were
 * pinned on each; one picked is drawn read-only in place of the open
 * spec, with the comments pinned on it, until the viewer goes back to it or
 * restores it. The Overview is the mockup's home, to look at and comment on,
 * never to edit: it shows while no page is open, and stays mounted, hidden,
 * while one is, so returning to it boots nothing. The page's own frame
 * boots once the Overview settled and stays; a page opened from the Overview
 * shows its capture until the frame drew it, and one opened from another
 * page keeps that page on screen until then (`useMockupViewerActivation`).
 * A page opened from the Overview shows a ✕, which, as Escape once nothing
 * else takes it, goes back to it; each page opened is a new entry of the
 * browser's history. A page fits the canvas's width until it is zoomed, with
 * Ctrl or ⌘ and the wheel, a pinch, or the toolbar, around the pointer; the
 * wheel pans it, sideways too once it is wider than the canvas. The toolbar's
 * Hand drags the view and picks nothing (`useMockupViewerTool`). Preview hands
 * every click to the page (`useMockupToolModes`). The top bar's Database switch puts the DB explorer
 * over the canvas. The sidebar's Modules button opens the module store. A
 * module with tenancy, such as `saas`, puts the mockup in SaaS mode, on the
 * first tenant until another is picked. Export PDF prints the mockup as
 * `mockup_export_pdf` does. A page that differs from its built page shows
 * Sync from build under Open in the Overview, and a badge over the canvas
 * while it is open; either converts that page from the built page again,
 * once confirmed (`useMockupSyncFromBuild`). The top bar's "Use my own agent"
 * opens the own-agent panel over the canvas: the plugin's install commands
 * and a prompt to copy for each thing a coding agent does with this mockup. It
 * opens by itself while no assistant runs. "Build it" and "Resolve with AI"
 * have an arrow menu that copies the same prompt.
 */
const props = defineProps<{
  name: string;
  initialWidth?: MockupWidth;
  /** The tenant SaaS mode starts on, as the page's query names it. */
  initialTenant?: string;
}>();

const { t } = useI18n();
const { $authFetch } = useAuthFetch();
const assistant = useAssistantActions();
const toast = useToast();
const { copyText } = useCopyFeedback();
const config = useDmsRuntimeConfig();
const headerRef = useSidePanelHeaderRef();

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
  absentModules,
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
const { previewSrc } = useMockupPreviewSrc(
  computed(() => (isStoreOpen.value ? undefined : framePage.value)),
);
const { tenant, pickTenant } = useMockupTenancy(
  modules,
  computed(() => shown.value?.tenants),
  props.initialTenant,
);
const pdf = useMockupViewerExport(props.name, tenant);
const { sidebars, sidebarOf } = useMockupSidebars(shown, tenant, pages);
const syncBuild = useMockupSyncFromBuild({
  name: props.name,
  viewer: session.viewer,
  pages,
  openPage: computed(() =>
    isOverview.value ? undefined : viewedPage.value?.id,
  ),
  isReadOnly,
});
const { handoff, runs, handOff, build, resolveComments, commandOf } =
  useMockupViewerHandoff({
    name: props.name,
    title: () => title.value,
    spec,
    currentPage: viewedPage,
    pages,
    catalog,
    isOverview,
  });

const ownAgent = useMockupOwnAgent({
  hasAssistant: computed(() => assistant.value !== null),
});
const agentPrompts = computed(() => {
  const page = isOverview.value ? undefined : viewedPage.value;
  return ownAgentPrompts(t, {
    mockup: handoff.mockup(),
    build: commandOf("build"),
    resolve: commandOf("resolve-comments"),
    ...(page && { page: { title: page.title } }),
  });
});

/** Copies the full command for the developer's own agent, as the panel lists it. */
async function copyAgentPrompt(
  source: "build" | "resolve-comments",
): Promise<void> {
  await copyText(commandOf(source), true);
  toast.add({ color: "success", title: t("dms.mockup.agent_copied") });
}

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
  onSelect: () => panels.reveal("right"),
  isHeld: locks.isHeld,
  holders: locks.holders,
});
const overview = useMockupOverview({
  name: props.name,
  isOpen: isOverview,
  pages,
  categories,
  sidebars,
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
  isActive: computed(() => !database.isOpen.value),
});
const { isPreviewing, mode } = useMockupToolModes({
  name: props.name,
  editing,
  pins,
  isOverview,
  post: (message) => bridge.post(message),
  focusCanvas: () => focusCanvas(),
});

const { canEdit, showsLeft, showsInspector, gridClass, handles, setPanel } =
  useMockupGridLayout({
    panels,
    spec,
    isReadOnly,
    isOverview,
    isDatabase: database.isOpen,
    isPreviewing,
    isVirtual,
    isHistoryOpen: history.isOpen,
    focusCanvas: () => focusCanvas(),
  });
const navigation = useMockupNavigation({
  title,
  categories,
  pages,
  currentPage,
  viewedPage,
  modules,
  settings,
  absentModules,
  isStoreOpen,
  canEdit,
  sidebarOf,
});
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
  page: () => pageCamera,
});

const activation = useMockupViewerActivation({
  name: props.name,
  framePage,
  isStoreOpen,
  tenant,
  sidebars,
  width,
  document: previewSrc,
  isRequested: computed(() => requestedPage.value !== undefined),
  isSettled: overview.isSettled,
});

const {
  bridge,
  sketchStates,
  pageCamera,
  canvasBindings,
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
  tool: viewerTool,
  width,
  shown,
  pages,
  currentPage: framePage,
  spec,
  requested: requestedPage,
  record,
  query,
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

const { problems, focusProblem } = useMockupPanelReveal({
  panels,
  selection: editing.selection,
  issues,
  warnings,
  spec,
  catalog: catalog.byType,
  focusWarning,
  closeDatabase: database.close,
});
</script>

<template>
  <div class="bg-default flex h-dvh flex-col" data-dms-mockup-viewer>
    <MockupTopBar
      ref="headerRef"
      v-model:width="width"
      v-model:previewing="isPreviewing"
      :title="title"
      :is-overview="isOverview"
      :has-database="database.isAvailable.value"
      :is-database-open="database.isOpen.value"
      :problems="problems"
      :is-connected="isConnected"
      :is-history-open="history.isOpen.value"
      :is-building="runs.isRunning('build')"
      :is-exporting="pdf.isExporting.value"
      :export-progress="pdf.progress.value"
      :is-own-agent-open="ownAgent.isOpen.value"
      @history="history.toggle"
      @database="database.toggle"
      @build="build"
      @own-agent="ownAgent.toggle"
      @copy-prompt="copyAgentPrompt('build')"
      @export="pdf.run"
      @rename="(next) => editing.edit({ kind: 'setTitle', title: next })"
      @shortcuts="showsShortcuts = true"
      @problem="focusProblem"
    />
    <div class="flex min-h-0 flex-1 flex-col" :class="SIDE_PANEL_ROOM_CLASS">
      <MockupStatusBanners
        :has-save-failed="editor.hasFailed.value"
        :has-request-failed="hasRequestFailed"
        :history="history"
      />
      <MockupOwnAgent
        v-if="ownAgent.isOpen.value"
        :prompts="agentPrompts"
        @close="ownAgent.close"
      />
      <div class="grid min-h-0 flex-1" :class="gridClass">
        <MockupEditPanel
          v-if="showsLeft && spec"
          :blocks="catalog.blocks.value"
          :has-catalog-failed="catalog.hasFailed.value"
          :rows="editing.rows.value"
          :selection="editing.selection.value"
          :layers="editing.layers"
          :pages="spec.pages"
          :categories="specCategories(spec)"
          :current-page="viewedPage?.id"
          @arm="editing.armPlacing"
          @drag-start="(type) => (editing.drag.value = { kind: 'add', type })"
          @drag-end="editing.drag.value = undefined"
          @select="editing.selectBlock"
          @open="(id) => (requestedPage = id)"
          @edit="editing.edit"
          @section="sections.write"
          @close="setPanel('left', false)"
        />
        <div class="dms-canvas-container relative min-h-0 min-w-0">
          <main
            v-show="!isOverview || !pages.length"
            ref="canvas"
            tabindex="-1"
            class="bg-muted absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-x-none bg-local px-6 pt-6 pb-24 outline-none"
            v-bind="canvasBindings"
            data-dms-mockup-canvas
            @click="onCanvasClick"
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
                  :class="activation.frameClass.value"
                  :src="activation.isBooted.value ? previewSrc : undefined"
                  :title="t('dms.mockup.frame_title')"
                  :style="previewStyle"
                />
                <MockupEditLayer
                  v-if="spec && !isReadOnly && !isPreviewing && !isVirtual"
                  :editing="editing"
                  :is-blocked="!!locks.blocker.value"
                  :scale="scale"
                />
                <MockupPinLayer
                  v-if="currentPage && !isStoreOpen && !isOverview"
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
            :name="name"
            :tenant="tenant"
            :sidebars="sidebars"
            :pages="pages"
            :categories="categories"
            :modules="modules"
            :settings="settings"
            :navigation-title="title"
            :tool="viewerTool"
            :has-minimap="!database.isOpen.value"
            :out-of-sync="syncBuild.outOfSync.value"
            :syncing="syncBuild.syncing.value"
            @open="openPage"
            @sync="syncBuild.sync"
          />
          <MockupToolbar
            v-if="pages.length && !database.isOpen.value"
            v-model:placing="pins.isPlacing.value"
            :can-undo="editor.canUndo.value && canEdit"
            :can-redo="editor.canRedo.value && canEdit"
            :is-overview="isOverview"
            :overview="overview"
            :page="pageCamera"
            :tool="viewerTool.tool.value"
            :is-hand="viewerTool.isHand.value"
            @choose="viewerTool.choose"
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
            :handles="handles"
            :out-of-sync="syncBuild.open.value"
            @close="closePage"
            @sync="syncBuild.syncOpen"
            @resolve="resolveComments"
            @copy-prompt="copyAgentPrompt('resolve-comments')"
            @panel="setPanel($event, true)"
          />
        </div>
        <MockupHistoryPanel
          v-if="history.isOpen.value"
          :versions="history.versions.value"
          :previewing="history.previewing.value?.seq"
          :is-loading="history.isLoading.value"
          :has-failed="history.hasFailed.value"
          @preview="history.preview"
          @restore="history.confirming.value = $event"
          @delete="history.confirmingDelete.value = $event"
          @close="history.close"
        />
        <MockupInspector
          v-else-if="showsInspector && spec"
          :spec="spec"
          :page="pageIndex"
          :selection="editing.selection.value"
          :item="editing.itemSelection.value"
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
          @close="setPanel('right', false)"
        />
      </div>
    </div>
    <MockupViewerDialogs
      v-model:prompt="handoff.fallback.value"
      v-model:shortcuts="showsShortcuts"
      v-model:replacing="replacing"
      :placing="editing.placing.value?.name"
      :blocks="catalog.blocks.value"
      :removing="sections.removing.value"
      @cancel="sections.cancel"
      @confirm="sections.confirm"
      @pick="editing.replaceWith"
    />
  </div>
</template>
