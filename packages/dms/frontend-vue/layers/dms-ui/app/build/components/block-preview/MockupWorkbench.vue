<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, watch } from "vue";
import { useMockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import {
  SIDE_PANEL_ROOM_CLASS,
  useSidePanelHeaderRef,
} from "../../composables/layout/sidePanelState";
import type { MockupWidth } from "../../utils/mockup";
import { drawnModes, type MockupMode } from "../../utils/mockupModes";
import MockupBuildReturnBar from "./build-page/MockupBuildReturnBar.vue";
import { MOCKUP_MODE_VIEWS } from "./mockupModeViews";
import MockupOwnAgentModal from "../../mockups/MockupOwnAgentModal.vue";
import MockupCustomerExportModal from "./MockupCustomerExportModal.vue";
import MockupCustomerImportModal from "./MockupCustomerImportModal.vue";
import MockupSearch from "./MockupSearch.vue";
import MockupStatusBanners from "./MockupStatusBanners.vue";
import MockupTopBar from "./MockupTopBar.vue";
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
 * `mockup_export_pdf` does. Export for a customer saves the diagram and a
 * picture of every page as one HTML file, whose comments come back through
 * the import of a customer's comments. A page that copies or extends a built page shows
 * Sync from build under Open in the Overview, and over the canvas while it
 * is open, with a warning when the page differs from it; either overwrites
 * that page with the built page once confirmed (`useMockupSyncFromBuild`).
 * The workbench draws the top bar and, under it, the view of the current
 * mode: Pages, described above, or Design system, the project's design
 * system drawn on a board beside its components and tuned from its settings
 * panel and its component inspector. "Build it" opens the build page, which
 * says what a build changes, starts it, and follows it (`useMockupBuild`); a
 * place it led to shows the way back to it above its view.
 * Ctrl K and the top bar's search button open the search of the mockup's
 * pages, blocks, components, tables and comments, each result going to the
 * thing and selecting it (`useMockupSearch`). The top bar counts
 * the mockup's health, which its panel lists with "Go to". A mode's view is
 * drawn the first time it is opened and stays mounted, hidden, while another
 * shows, so the page previews of Pages never load again. The mode and the
 * component selected live in the URL, so a reload reopens them; a mode
 * other than Pages is drawn once the workbench is mounted in the browser.
 */
const props = defineProps<{
  name: string;
  initialWidth?: MockupWidth;
  /** The tenant SaaS mode starts on, as the page's query names it. */
  initialTenant?: string;
}>();

const DesignStartModal = defineAsyncComponent(
  () => import("./design-system/start/DesignStartModal.vue"),
);

const workbench = useMockupWorkbench(props);
const {
  mode,
  editor,
  hasRequestFailed,
  history,
  handoff,
  showsShortcuts,
  replacing,
  catalog,
  editing,
  sections,
  design,
  designStart,
  canvasScheme,
  showsAgent,
  prompts,
  title,
  pages,
  customerExport,
  customerImport,
} = workbench;
const headerRef = useSidePanelHeaderRef();
const { t } = useI18n();
useHead({
  title: computed(() => `${title.value} · ${t("dms.mockup.studio.name")}`),
});

const opened = ref<ReadonlySet<MockupMode>>(new Set([mode.value]));
watch(mode, (shown) => (opened.value = new Set([...opened.value, shown])));
const isMounted = ref(false);
onMounted(() => (isMounted.value = true));
const drawn = computed(() => drawnModes(opened.value, isMounted.value));
const hasOpenedDesignStart = ref(designStart.isOpen.value);
watch(
  () => designStart.isOpen.value,
  (isOpen) => (hasOpenedDesignStart.value ||= isOpen),
);
</script>

<template>
  <div
    class="bg-default flex h-dvh flex-col"
    data-dms-mockup-viewer
    data-dms-chrome
  >
    <MockupTopBar ref="headerRef" :workbench="workbench" />
    <div class="flex min-h-0 flex-1 flex-col" :class="SIDE_PANEL_ROOM_CLASS">
      <MockupStatusBanners
        :has-save-failed="editor.hasFailed.value"
        :has-request-failed="hasRequestFailed"
        :history="history"
      />
      <MockupBuildReturnBar :workbench="workbench" />
      <template v-for="view in drawn" :key="view">
        <component
          :is="MOCKUP_MODE_VIEWS[view]"
          v-show="view === mode"
          :workbench="workbench"
          :data-dms-mockup-mode-view="view"
        />
      </template>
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
    <MockupSearch :workbench="workbench" />
    <MockupOwnAgentModal v-model:open="showsAgent" :prompts="prompts" />
    <MockupCustomerExportModal :exporting="customerExport" />
    <MockupCustomerImportModal :importing="customerImport" :pages="pages" />
    <DesignStartModal
      v-if="hasOpenedDesignStart"
      :flow="designStart"
      :design="design"
      :scheme="canvasScheme"
    />
  </div>
</template>
